"""Fraud case persistence: creation, de-duplication, flagging and risk escalation."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any

from ..config import CIRCULAR_RULE
from ..db import accounts, fraud_cases, transactions
from ..utils import utcnow
from .audit import log_event
from .graph_store import graph_store

PATTERNS = {
    "CIRCULAR_ROUTING": "RULE-CIRCULAR-01",
    "STRUCTURING_SMURFING": "RULE-SMURFING-02",
    "HIGH_VELOCITY_BURST": "RULE-VELOCITY-03",
    "RAPID_FORWARDING": "RULE-RAPID-04",
}

_SEVERITY = {"CRITICAL": "CRITICAL", "HIGH": "HIGH", "MEDIUM": "WARNING", "LOW": "INFO"}


def is_duplicate(fingerprint: str, txn_ids: list[str]) -> bool:
    """Same fingerprint and either overlapping transactions or a still-active recent case."""
    recent = utcnow() - timedelta(hours=CIRCULAR_RULE["time_window_hours"])
    return (
        fraud_cases.find_one(
            {
                "cycle_fingerprint": fingerprint,
                "$or": [
                    {"transactions": {"$in": txn_ids}},
                    {"status": {"$ne": "Resolved"}, "created_at": {"$gte": recent}},
                ],
            },
            {"_id": 1},
        )
        is not None
    )


def create_case(
    *,
    pattern: str,
    involved_accounts: list[str],
    txns: list[dict[str, Any]],
    ordered_path: list[str],
    hops: int,
    risk_level: str,
    reason: str,
    fingerprint: str,
    source: str,
    risk_accounts: list[str] | None = None,
    risk_penalty: int = 0,
    risk_floor: int | None = None,
    created_at: datetime | None = None,
    status: str = "Open",
    analyst_notes: list[dict[str, Any]] | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    now = created_at or utcnow()
    case_id = f"CASE-{now.year}-{uuid.uuid4().hex[:6].upper()}"
    ts = sorted(t["timestamp"] for t in txns)
    window_h = round((ts[-1] - ts[0]).total_seconds() / 3600, 2) if ts else 0.0
    txn_ids = [t["transaction_id"] for t in txns]
    total = round(sum(float(t["amount"]) for t in txns), 2)

    doc: dict[str, Any] = {
        "case_id": case_id,
        "case_key": f"KEY-{case_id}",
        "cycle_fingerprint": fingerprint,
        "pattern_type": pattern,
        "detection_rule": PATTERNS[pattern],
        "accounts": list(dict.fromkeys(involved_accounts)),
        "transactions": txn_ids,
        "ordered_cycle_path": ordered_path,
        "cycle_hops": hops,
        "total_volume": total,
        "time_window_hours": window_h,
        "risk_level": risk_level,
        "risk_penalty": risk_floor if risk_floor else risk_penalty,
        "status": status,
        "version": 0,
        "reason": reason,
        "analyst_notes": analyst_notes or [],
        "source": source,
        "created_at": now,
        "updated_at": now,
    }
    if extra:
        doc.update(extra)
    fraud_cases.insert_one(doc)

    transactions.update_many(
        {"transaction_id": {"$in": txn_ids}},
        {"$set": {"flagged": True, "flag_rule": PATTERNS[pattern]}, "$addToSet": {"case_ids": case_id}},
    )
    graph_store.mark_flagged([(t["sender_id"], t["receiver_id"]) for t in txns])

    targets = risk_accounts if risk_accounts is not None else doc["accounts"]
    if targets and status != "Resolved":
        if risk_floor:
            accounts.update_many({"account_id": {"$in": targets}}, {"$max": {"risk_score": risk_floor}})
        if risk_penalty:
            accounts.update_many(
                {"account_id": {"$in": targets}},
                [{"$set": {"risk_score": {"$min": [100, {"$add": ["$risk_score", risk_penalty]}]}}}],
            )

    log_event(
        "FRAUD_CASE_GENERATED",
        "CRITICAL" if pattern == "CIRCULAR_ROUTING" else _SEVERITY.get(risk_level, "INFO"),
        {
            "pattern": pattern,
            "accounts": doc["accounts"],
            "transactions": txn_ids,
            "total_volume": total,
            "source": source,
        },
        case_id=case_id,
        timestamp=now,
    )
    return doc
