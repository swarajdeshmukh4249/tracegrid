"""TraceGrid detection engine.

Rule 1  RULE-CIRCULAR-01   Circular routing (3-6 hops, <=72h, >=75% capital retained)
Rule 2  RULE-SMURFING-02   Structuring / smurfing (fan-out to >=3 mules, fan-in to one recipient)
Rule 3  RULE-VELOCITY-03   High-velocity burst (>5 outbound transfers within 1 hour)
Rule 4  RULE-RAPID-04      Rapid pass-through (intermediary forwards >=85% within 120 min)

Rule 1 runs in real time inside create_transaction(); all four rules run in the batch engine.
"""
from __future__ import annotations

import random
import threading
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Callable

from ..config import CIRCULAR_RISK_FLOOR, CIRCULAR_RULE, RAPID_RULE, SMURFING_RULE, VELOCITY_RULE
from ..db import fraud_cases, transactions
from ..utils import cycle_fingerprint, hours_between, pattern_fingerprint, utcnow
from .audit import log_event
from .cases import create_case, is_duplicate

detection_lock = threading.RLock()

_TXN_FIELDS = {
    "_id": 0,
    "transaction_id": 1,
    "sender_id": 1,
    "receiver_id": 1,
    "amount": 1,
    "timestamp": 1,
    "mode": 1,
    "flagged": 1,
}

Txn = dict[str, Any]


# ---------------------------------------------------------------------------
# Rule 1: circular routing
# ---------------------------------------------------------------------------
def _find_cycle(closing: Txn, out_edges: Callable[[str], list[Txn]]) -> list[Txn] | None:
    """Shortest chronological path receiver -> ... -> sender that, with `closing`, forms a loop.

    Each hop must happen no earlier than the previous one, the whole loop must sit inside the
    72h window ending at the closing transfer, and the closing amount must retain at least
    (1 - tolerance) of the opening amount.
    """
    sender, origin, t_close = closing["sender_id"], closing["receiver_id"], closing["timestamp"]
    lo = t_close - timedelta(hours=CIRCULAR_RULE["time_window_hours"])
    tol = CIRCULAR_RULE["amount_variance_tolerance"]
    max_hops, min_hops = CIRCULAR_RULE["max_hops"], CIRCULAR_RULE["min_hops"]
    best: list[Txn] | None = None

    def dfs(node: str, path: list[Txn], visited: set[str], last_ts: datetime) -> None:
        nonlocal best
        if len(path) + 2 > max_hops:  # next edge + closing edge
            return
        if best is not None and len(path) + 1 >= len(best):
            return
        for e in out_edges(node):
            ts = e["timestamp"]
            if e["transaction_id"] == closing["transaction_id"] or ts < lo or ts > t_close or ts < last_ts:
                continue
            nxt = e["receiver_id"]
            if nxt == sender:
                cand = path + [e]
                if len(cand) + 1 < min_hops:
                    continue
                ratio = float(closing["amount"]) / max(float(cand[0]["amount"]), 0.01)
                if 1 - tol <= ratio <= 1 + tol and (best is None or len(cand) < len(best)):
                    best = cand
                continue
            if nxt in visited:
                continue
            dfs(nxt, path + [e], visited | {nxt}, ts)

    dfs(origin, [], {origin}, lo)
    return best + [closing] if best else None


def _circular_case(cycle: list[Txn], source: str, **kwargs: Any) -> dict[str, Any] | None:
    path = [cycle[0]["sender_id"]] + [t["receiver_id"] for t in cycle]
    nodes = path[:-1]
    fp = cycle_fingerprint(nodes)
    ids = [t["transaction_id"] for t in cycle]
    if is_duplicate(fp, ids):
        transactions.update_many({"transaction_id": {"$in": ids}}, {"$set": {"flagged": True}})
        return None
    hops = len(cycle)
    window = hours_between(cycle[0]["timestamp"], cycle[-1]["timestamp"])
    retention = min(100.0, round(float(cycle[-1]["amount"]) / float(cycle[0]["amount"]) * 100, 1))
    reason = (
        f"{hops}-Hop Circular Transfer detected: Funds routed through {' -> '.join(path)} "
        f"within {window} hours with {retention:g}% capital retention."
    )
    return create_case(
        pattern="CIRCULAR_ROUTING",
        involved_accounts=nodes,
        txns=cycle,
        ordered_path=path,
        hops=hops,
        risk_level="CRITICAL",
        reason=reason,
        fingerprint=fp,
        source=source,
        risk_floor=CIRCULAR_RISK_FLOOR,
        **kwargs,
    )


def check_and_persist_realtime_cycle(txn: Txn) -> dict[str, Any] | None:
    """Real-time hook: does this new transfer close a laundering loop?"""
    t_close = txn["timestamp"]
    lo = t_close - timedelta(hours=CIRCULAR_RULE["time_window_hours"])
    cache: dict[str, list[Txn]] = {}

    def out_edges(node: str) -> list[Txn]:
        if node not in cache:
            cache[node] = list(
                transactions.find(
                    {"sender_id": node, "timestamp": {"$gte": lo, "$lte": t_close}}, _TXN_FIELDS
                )
                .sort("timestamp", 1)
                .limit(300)
            )
        return cache[node]

    with detection_lock:
        cycle = _find_cycle(txn, out_edges)
        if not cycle:
            return None
        return _circular_case(cycle, "REALTIME")


# ---------------------------------------------------------------------------
# Rule 2: structuring / smurfing
# ---------------------------------------------------------------------------
def build_smurfing_case(origin: str, fan_out: list[Txn], fan_in: list[Txn], recipient: str,
                        source: str, **kwargs: Any) -> dict[str, Any] | None:
    mules = list(dict.fromkeys(t["receiver_id"] for t in fan_out))
    txns = fan_out + fan_in
    ids = [t["transaction_id"] for t in txns]
    fp = pattern_fingerprint("SMRF", [origin, recipient, *sorted(mules)])
    if is_duplicate(fp, ids):
        return None
    out_total = sum(float(t["amount"]) for t in fan_out)
    window = hours_between(min(t["timestamp"] for t in txns), max(t["timestamp"] for t in txns))
    risk = "CRITICAL" if len(mules) >= 5 or out_total >= 500_000 else "HIGH"
    reason = (
        f"Structuring detected: {origin} dispersed ₹{out_total:,.0f} to {len(mules)} mule accounts "
        f"({', '.join(mules)}) which consolidated funds into {recipient} within {window} hours."
    )
    return create_case(
        pattern="STRUCTURING_SMURFING",
        involved_accounts=[origin, *mules, recipient],
        txns=sorted(txns, key=lambda t: t["timestamp"]),
        ordered_path=[origin, "*", recipient],
        hops=2,
        risk_level=risk,
        reason=reason,
        fingerprint=fp,
        source=source,
        risk_penalty=SMURFING_RULE["penalty"],
        extra={**(kwargs.pop("extra", None) or {}), "mule_accounts": mules},
        **kwargs,
    )


def _detect_smurfing(by_sender: dict[str, list[Txn]], bd: Callable[[list[Txn]], dict]) -> int:
    window = timedelta(hours=SMURFING_RULE["window_hours"])
    found = 0
    for origin, outs in by_sender.items():
        if len(outs) < SMURFING_RULE["min_mules"]:
            continue
        i = 0
        while i < len(outs):
            first = outs[i]
            burst = [o for o in outs[i:] if o["timestamp"] - first["timestamp"] <= window and o["receiver_id"] != origin]
            if len({o["receiver_id"] for o in burst}) < SMURFING_RULE["min_mules"]:
                i += 1
                continue
            converge: dict[str, list[tuple[Txn, Txn]]] = defaultdict(list)
            for f in burst:
                if f.get("flagged"):
                    continue
                mule = f["receiver_id"]
                for g in by_sender.get(mule, []):
                    if (not g.get("flagged") and f["timestamp"] < g["timestamp"] <= f["timestamp"] + window
                            and float(g["amount"]) >= SMURFING_RULE["min_forward_ratio"] * float(f["amount"])
                            and g["receiver_id"] not in (origin, mule)):
                        converge[g["receiver_id"]].append((f, g))
            hit = False
            for recipient, pairs in converge.items():
                mules = {f["receiver_id"] for f, _ in pairs}
                if len(mules) >= SMURFING_RULE["min_mules"] and recipient not in mules:
                    fan_out = list({f["transaction_id"]: f for f, _ in pairs}.values())
                    fan_in = list({g["transaction_id"]: g for _, g in pairs}.values())
                    if build_smurfing_case(origin, fan_out, fan_in, recipient, "ENGINE", **bd(fan_out + fan_in)):
                        found += 1
                        hit = True
                        for t in fan_out + fan_in:
                            t["flagged"] = True
            i += len(burst) if hit else 1
    return found


# ---------------------------------------------------------------------------
# Rule 3: high-velocity burst
# ---------------------------------------------------------------------------
def build_velocity_case(sender: str, burst: list[Txn], source: str, **kwargs: Any) -> dict[str, Any] | None:
    ids = [t["transaction_id"] for t in burst]
    if fraud_cases.find_one({"pattern_type": "HIGH_VELOCITY_BURST", "transactions": {"$in": ids}}, {"_id": 1}):
        return None
    total = sum(float(t["amount"]) for t in burst)
    minutes = round((burst[-1]["timestamp"] - burst[0]["timestamp"]).total_seconds() / 60, 1)
    risk = "HIGH" if len(burst) >= 9 or total >= 300_000 else "MEDIUM"
    reason = (
        f"High-velocity burst: {sender} initiated {len(burst)} outbound transfers totalling "
        f"₹{total:,.0f} within {minutes:g} minutes."
    )
    receivers = list(dict.fromkeys(t["receiver_id"] for t in burst))
    return create_case(
        pattern="HIGH_VELOCITY_BURST",
        involved_accounts=[sender, *receivers],
        txns=burst,
        ordered_path=[sender, "*"],
        hops=1,
        risk_level=risk,
        reason=reason,
        fingerprint=pattern_fingerprint("VELO", [sender, ids[0]]),
        source=source,
        risk_accounts=[sender],
        risk_penalty=VELOCITY_RULE["penalty"],
        **kwargs,
    )


def _detect_velocity(by_sender: dict[str, list[Txn]], bd: Callable[[list[Txn]], dict]) -> int:
    window = timedelta(minutes=VELOCITY_RULE["window_minutes"])
    found = 0
    for sender, outs in by_sender.items():
        i = 0
        while i < len(outs):
            j = i
            while j < len(outs) and outs[j]["timestamp"] - outs[i]["timestamp"] <= window:
                j += 1
            if j - i >= VELOCITY_RULE["min_txns"]:
                if build_velocity_case(sender, outs[i:j], "ENGINE", **bd(outs[i:j])):
                    found += 1
                i = j
            else:
                i += 1
    return found


# ---------------------------------------------------------------------------
# Rule 4: rapid pass-through forwarding
# ---------------------------------------------------------------------------
def build_rapid_case(f: Txn, g: Txn, source: str, **kwargs: Any) -> dict[str, Any] | None:
    ids = [f["transaction_id"], g["transaction_id"]]
    fp = pattern_fingerprint("RAPD", ids)
    if is_duplicate(fp, ids):
        return None
    a, b, c = f["sender_id"], f["receiver_id"], g["receiver_id"]
    pct = round(float(g["amount"]) / float(f["amount"]) * 100, 1)
    minutes = round((g["timestamp"] - f["timestamp"]).total_seconds() / 60)
    reason = (
        f"Rapid pass-through: {b} forwarded {pct:g}% of ₹{float(f['amount']):,.0f} received from {a} "
        f"to {c} within {minutes} minutes of receipt."
    )
    return create_case(
        pattern="RAPID_FORWARDING",
        involved_accounts=[a, b, c],
        txns=[f, g],
        ordered_path=[a, b, c],
        hops=2,
        risk_level="HIGH",
        reason=reason,
        fingerprint=fp,
        source=source,
        risk_accounts=[b],
        risk_penalty=RAPID_RULE["penalty"],
        **kwargs,
    )


def _detect_rapid(txns: list[Txn], by_receiver: dict[str, list[Txn]], bd: Callable[[list[Txn]], dict]) -> int:
    window = timedelta(minutes=RAPID_RULE["window_minutes"])
    found = 0
    for g in txns:
        if g.get("flagged"):
            continue
        b = g["sender_id"]
        best = None
        for f in by_receiver.get(b, []):
            if f.get("flagged") or f["sender_id"] == g["receiver_id"]:
                continue
            if not (g["timestamp"] - window <= f["timestamp"] < g["timestamp"]):
                continue
            if RAPID_RULE["forward_ratio"] * float(f["amount"]) <= float(g["amount"]) <= float(f["amount"]):
                if best is None or f["timestamp"] > best["timestamp"]:
                    best = f
        if best and build_rapid_case(best, g, "ENGINE", **bd([best, g])):
            best["flagged"] = g["flagged"] = True
            found += 1
    return found


# ---------------------------------------------------------------------------
# Batch engine
# ---------------------------------------------------------------------------
def run_detection_engine(lookback_days: int = 14, backdate: bool = False) -> dict[str, int]:
    """Scan recent history with all four rules.

    backdate=True stamps each case shortly after its last transaction (used when seeding
    history) instead of at scan time.
    """
    def bd(txns: list[Txn]) -> dict[str, Any]:
        if not backdate:
            return {}
        return {"created_at": min(utcnow(), max(t["timestamp"] for t in txns) + timedelta(minutes=random.uniform(2, 25)))}

    with detection_lock:
        since = utcnow() - timedelta(days=lookback_days)
        txns = list(transactions.find({"timestamp": {"$gte": since}}, _TXN_FIELDS).sort("timestamp", 1))
        by_sender: dict[str, list[Txn]] = defaultdict(list)
        by_receiver: dict[str, list[Txn]] = defaultdict(list)
        for t in txns:
            by_sender[t["sender_id"]].append(t)
            by_receiver[t["receiver_id"]].append(t)

        circular = 0
        for closing in reversed(txns):  # most recent closing transfers first
            if closing.get("flagged"):
                continue
            cycle = _find_cycle(closing, lambda n: [t for t in by_sender.get(n, []) if not t.get("flagged")])
            if cycle and _circular_case(cycle, "ENGINE", **bd(cycle)):
                circular += 1
                for t in cycle:
                    t["flagged"] = True

        result = {
            "circular_routing": circular,
            "structuring_smurfing": _detect_smurfing(by_sender, bd),
            "high_velocity_burst": _detect_velocity(by_sender, bd),
            "rapid_forwarding": _detect_rapid(txns, by_receiver, bd),
            "transactions_scanned": len(txns),
        }
        log_event("DETECTION_ENGINE_RUN", "INFO", result)
        return result
