from __future__ import annotations

import random
from datetime import datetime
from typing import Any

from fastapi import HTTPException

from ..db import accounts, transactions
from ..models import TransactionCreate
from ..utils import clean, short_id, utcnow
from .audit import log_event
from .detection import check_and_persist_realtime_cycle
from .graph_store import graph_store

HIGH_VALUE_THRESHOLD = 100_000


def insert_transaction(
    sender_id: str,
    receiver_id: str,
    amount: float,
    mode: str,
    timestamp: datetime | None = None,
    note: str | None = None,
) -> dict[str, Any]:
    """Persist a transfer document and dual-write it to the graph (no balance movement)."""
    ts = timestamp or utcnow()
    txn = {
        "transaction_id": f"TXN-{short_id()}",
        "sender_id": sender_id,
        "receiver_id": receiver_id,
        "amount": round(float(amount), 2),
        "mode": mode,
        "status": "COMPLETED",
        "flagged": False,
        "graph_sync_status": "PENDING",
        "note": note,
        "timestamp": ts,
        "created_at": ts,
    }
    transactions.insert_one(txn)
    txn["graph_sync_status"] = graph_store.sync_transaction(txn)
    txn.pop("_id", None)
    return txn


def create_transaction(payload: TransactionCreate) -> dict[str, Any]:
    sender_id = payload.sender_id.strip().upper()
    receiver_id = payload.receiver_id.strip().upper()
    amount = round(payload.amount, 2)
    if sender_id == receiver_id:
        raise HTTPException(400, "You cannot transfer money to your own account.")

    sender = accounts.find_one({"account_id": sender_id})
    receiver = accounts.find_one({"account_id": receiver_id})
    if not sender:
        raise HTTPException(404, f"Sender account {sender_id} not found.")
    if not receiver:
        raise HTTPException(404, f"Recipient account {receiver_id} not found.")
    if sender.get("status") != "ACTIVE":
        raise HTTPException(403, f"Account {sender_id} is {sender.get('status')}; outbound transfers are blocked.")
    if receiver.get("status") == "FROZEN":
        raise HTTPException(403, f"Recipient account {receiver_id} is frozen and cannot receive funds.")

    # Atomic conditional debit prevents overdrafts under concurrent transfers.
    debit = accounts.update_one(
        {"account_id": sender_id, "status": "ACTIVE", "balance": {"$gte": amount}},
        {"$inc": {"balance": -amount}},
    )
    if debit.modified_count == 0:
        raise HTTPException(
            400, f"Insufficient balance. Available: ₹{sender.get('balance', 0):,.2f}, requested: ₹{amount:,.2f}."
        )
    accounts.update_one({"account_id": receiver_id}, {"$inc": {"balance": amount}})

    txn = insert_transaction(sender_id, receiver_id, amount, payload.mode, note=payload.note)

    case = check_and_persist_realtime_cycle(txn)
    if amount >= HIGH_VALUE_THRESHOLD:
        log_event(
            "HIGH_VALUE_TRANSFER",
            "INFO",
            {"transaction_id": txn["transaction_id"], "sender": sender_id, "receiver": receiver_id, "amount": amount},
        )

    fresh = transactions.find_one({"transaction_id": txn["transaction_id"]}, {"_id": 0})
    balance = accounts.find_one({"account_id": sender_id}, {"balance": 1})["balance"]
    return {
        "transaction": clean(fresh),
        "balance": round(balance, 2),
        "receiver_name": receiver.get("customer_name"),
        "fraud_alert": (
            {
                "case_id": case["case_id"],
                "pattern_type": case["pattern_type"],
                "risk_level": case["risk_level"],
                "ordered_cycle_path": case["ordered_cycle_path"],
                "reason": case["reason"],
            }
            if case
            else None
        ),
    }


def random_mode(amount: float) -> str:
    if amount >= 200_000:
        return random.choice(["RTGS", "NEFT"])
    if amount >= 50_000:
        return random.choice(["IMPS", "NEFT", "RTGS"])
    return random.choice(["UPI", "UPI", "IMPS", "NEFT"])
