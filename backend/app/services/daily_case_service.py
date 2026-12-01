"""Continuous staggered simulation daemon.

Spreads 8 simulated cases across each local day — one per 3-hour slot, at 01:30, 04:30,
07:30 ... 22:30 — so an investigator sees ~3 cases at 9 AM, 6-7 by evening, 8 by night.
It only ever inserts: real, investigator-touched or live-detected cases are never modified.
The same thread periodically runs the batch detection engine and replays pending Neo4j syncs.
"""
from __future__ import annotations

import logging
import random
import threading
import time as _time
from datetime import date, datetime, timedelta
from typing import Any

from ..config import settings
from ..db import accounts, fraud_cases
from ..utils import local_to_utc, utcnow
from .cases import create_case
from .detection import (
    _circular_case,
    build_rapid_case,
    build_smurfing_case,
    build_velocity_case,
    detection_lock,
    run_detection_engine,
)
from .graph_store import graph_store
from .transactions import insert_transaction, random_mode

log = logging.getLogger("tracegrid.daemon")

SLOTS_PER_DAY = 8
SLOT_HOURS = 3
SLOT_OFFSET_HOURS = 1.5
PATTERN_WEIGHTS = {
    "CIRCULAR_ROUTING": 0.4,
    "STRUCTURING_SMURFING": 0.2,
    "HIGH_VELOCITY_BURST": 0.2,
    "RAPID_FORWARDING": 0.2,
}
ANALYSTS = ["R. Kulkarni", "S. Iyer", "M. Khan", "A. Fernandes", "P. Rao"]
RESOLUTION_NOTES = [
    "Counterparty KYC re-verified; loop corroborated with beneficiary statements. STR filed with FIU-IND.",
    "Linked accounts placed under enhanced due diligence; funds traced to shell entity.",
    "False positive: inter-company treasury sweep with documented agreements.",
    "Escalated to compliance head; accounts restricted pending law-enforcement request.",
]
INVESTIGATING_NOTES = [
    "Pulled 90-day statements for all hops; awaiting branch KYC docs.",
    "Requested device / IP fingerprints from digital channels team.",
    "Beneficiary bank contacted via SFMS for counterparty details.",
]


def slot_times(day: date) -> list[datetime]:
    base = datetime.combine(day, datetime.min.time())
    return [base + timedelta(hours=SLOT_OFFSET_HOURS + k * SLOT_HOURS) for k in range(SLOTS_PER_DAY)]


def _network_pool() -> tuple[list[str], list[str]]:
    mules = [a["account_id"] for a in accounts.find({"mule_pool": True, "status": {"$ne": "FROZEN"}}, {"account_id": 1})]
    normal = [
        a["account_id"]
        for a in accounts.find({"account_id": {"$regex": "^NET-"}, "mule_pool": {"$ne": True}, "role": {"$exists": False}}, {"account_id": 1})
    ]
    return mules, normal


def _pick(n: int, exclude: set[str] | None = None) -> list[str]:
    mules, normal = _network_pool()
    exclude = exclude or set()
    chosen: list[str] = []
    while len(chosen) < n:
        pool = mules if (mules and random.random() < 0.85) else (normal or mules)
        cand = random.choice(pool)
        if cand not in chosen and cand not in exclude:
            chosen.append(cand)
    return chosen


def _amt(lo: float, hi: float, step: int = 100) -> float:
    return float(round(random.uniform(lo, hi) / step) * step)


def generate_simulated_case(
    created_at: datetime | None = None,
    pattern: str | None = None,
    source: str = "SIMULATED",
    status: str = "Open",
    notes: list[dict[str, Any]] | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Fabricate a realistic transaction pattern in the network and open a case for it."""
    end = created_at or utcnow()
    pattern = pattern or random.choices(list(PATTERN_WEIGHTS), weights=list(PATTERN_WEIGHTS.values()))[0]
    kw = {"created_at": end, "status": status, "analyst_notes": notes or [], "extra": extra or {}}
    last = end - timedelta(minutes=random.uniform(2, 25))

    with detection_lock:
        if pattern == "CIRCULAR_ROUTING":
            hops = random.choice([3, 3, 4, 4, 4, 5, 6])
            ring = _pick(hops)
            span = timedelta(hours=random.choice([random.uniform(0.03, 2), random.uniform(2, 30), random.uniform(30, 68)]))
            stamps = sorted(last - span * random.random() for _ in range(hops - 1)) + [last]
            stamps[0] = last - span
            amount = _amt(80_000, 900_000, 500)
            cycle = []
            for i in range(hops):
                cycle.append(insert_transaction(ring[i], ring[(i + 1) % hops], amount, random_mode(amount), stamps[i]))
                amount = float(round(amount * random.uniform(0.95, 1.0), -2))
            return _circular_case(cycle, source, **kw)

        if pattern == "STRUCTURING_SMURFING":
            n = random.randint(3, 6)
            people = _pick(n + 2)
            origin, recipient, mules = people[0], people[1], people[2:]
            t0 = last - timedelta(hours=random.uniform(6, 20))
            fan_out, fan_in = [], []
            for m in mules:
                a = _amt(38_000, 49_500)
                ts_out = t0 + timedelta(minutes=random.uniform(0, 300))
                fan_out.append(insert_transaction(origin, m, a, random.choice(["UPI", "IMPS"]), ts_out))
                ts_in = min(last, ts_out + timedelta(hours=random.uniform(1, 10)))
                fan_in.append(insert_transaction(m, recipient, float(round(a * random.uniform(0.9, 0.99), -1)), "IMPS", ts_in))
            return build_smurfing_case(origin, fan_out, fan_in, recipient, source, **kw)

        if pattern == "HIGH_VELOCITY_BURST":
            n = random.randint(6, 11)
            sender = _pick(1)[0]
            receivers = _pick(min(n, 6), exclude={sender})
            t0 = last - timedelta(minutes=random.uniform(20, 55))
            stamps = sorted(t0 + (last - t0) * random.random() for _ in range(n))
            burst = [
                insert_transaction(sender, random.choice(receivers), _amt(4_000, 60_000), random.choice(["UPI", "IMPS"]), ts)
                for ts in stamps
            ]
            return build_velocity_case(sender, burst, source, **kw)

        a, b, c = _pick(3)
        x = _amt(100_000, 1_000_000, 500)
        t1 = last - timedelta(minutes=random.uniform(8, 115))
        f = insert_transaction(a, b, x, random_mode(x), t1)
        y = float(round(x * random.uniform(0.86, 0.995), -2))
        g = insert_transaction(b, c, y, random_mode(y), last)
        return build_rapid_case(f, g, source, **kw)


def _historical_status(created_at: datetime) -> tuple[str, list[dict[str, Any]]]:
    age_days = (utcnow() - created_at).total_seconds() / 86400
    p_open, p_inv = (0.35, 0.35) if age_days < 3 else (0.06, 0.22)
    roll = random.random()
    if roll < p_open:
        return "Open", []
    analyst = random.choice(ANALYSTS)
    t1 = created_at + timedelta(hours=random.uniform(1, 10))
    notes = [{"analyst": analyst, "note": random.choice(INVESTIGATING_NOTES), "from_status": "Open",
              "to_status": "Investigating", "timestamp": t1}]
    if roll < p_open + p_inv:
        return "Investigating", notes
    notes.append({"analyst": analyst, "note": random.choice(RESOLUTION_NOTES), "from_status": "Investigating",
                  "to_status": "Resolved", "timestamp": t1 + timedelta(hours=random.uniform(2, 30))})
    return "Resolved", notes


def ensure_day(day: date, upto_local: datetime | None = None, historical: bool = False) -> int:
    """Create any missing simulated case for each elapsed slot of `day`. Idempotent."""
    created = 0
    now_utc = utcnow()
    for k, slot in enumerate(slot_times(day)):
        if upto_local and slot > upto_local:
            break
        if fraud_cases.find_one({"source": "SIMULATED", "sim_day": day.isoformat(), "sim_slot": k}, {"_id": 1}):
            continue
        at = min(local_to_utc(slot + timedelta(minutes=random.uniform(0, 35))), now_utc)
        status, notes = _historical_status(at) if historical else ("Open", [])
        if status != "Open" and any(n["timestamp"] > now_utc for n in notes):
            status, notes = "Open", []
        if generate_simulated_case(at, status=status, notes=notes,
                                   extra={"sim_day": day.isoformat(), "sim_slot": k}):
            created += 1
    return created


class DailyCaseService(threading.Thread):
    def __init__(self) -> None:
        super().__init__(name="daily-case-service", daemon=True)
        self._halt = threading.Event()
        self._last_engine = 0.0
        self.last_tick: datetime | None = None

    def stop(self) -> None:
        self._halt.set()

    def tick(self) -> None:
        now_local = datetime.now()
        today = now_local.date()
        ensure_day(today - timedelta(days=1), historical=True)
        ensure_day(today, upto_local=now_local)
        if _time.monotonic() - self._last_engine >= settings.ENGINE_INTERVAL_SECONDS:
            self._last_engine = _time.monotonic()
            run_detection_engine()
            graph_store.resync_pending()
        self.last_tick = utcnow()

    def run(self) -> None:
        log.info("Daily case service started")
        while not self._halt.is_set():
            try:
                self.tick()
            except Exception:  # noqa: BLE001 - keep the daemon alive
                log.exception("daily case service tick failed")
            self._halt.wait(settings.DAEMON_TICK_SECONDS)


daily_service = DailyCaseService()

__all__ = ["create_case", "daily_service", "ensure_day", "generate_simulated_case", "slot_times"]
