"""Shared helpers: timezone-naive UTC handling, ids, fingerprints, serialisation."""
from __future__ import annotations

import hashlib
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import Any


def utcnow() -> datetime:
    """Timezone-naive UTC 'now' (PyMongo returns naive UTC datetimes)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def naive_utc(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if value.tzinfo is not None:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


def local_to_utc(local_naive: datetime) -> datetime:
    """Interpret a naive datetime as server-local time and return naive UTC."""
    return local_naive.astimezone(timezone.utc).replace(tzinfo=None)


def server_tz_offset_minutes() -> int:
    """Same sign convention as JS Date.getTimezoneOffset(): UTC - local, in minutes."""
    off = datetime.now().astimezone().utcoffset() or timedelta(0)
    return int(-off.total_seconds() // 60)


def local_day_bounds(day: str, tz_offset: int) -> tuple[datetime, datetime]:
    d = date.fromisoformat(day)
    start = datetime.combine(d, time.min) + timedelta(minutes=tz_offset)
    return start, start + timedelta(days=1)


def resolve_range(
    day: str | None, start_date: str | None, end_date: str | None, tz_offset: int | None
) -> tuple[datetime | None, datetime | None]:
    """Return a naive-UTC [start, end) window for a local date or local date range."""
    tz = server_tz_offset_minutes() if tz_offset is None else tz_offset
    if start_date or end_date:
        s = local_day_bounds(start_date or end_date, tz)[0]
        e = local_day_bounds(end_date or start_date, tz)[1]
        if e < s:
            s, e = e - timedelta(days=1), s + timedelta(days=1)
        return s, e
    if day:
        return local_day_bounds(day, tz)
    return None, None


def short_id(n: int = 8) -> str:
    return uuid.uuid4().hex[:n].upper()


def md5_8(text: str) -> str:
    return hashlib.md5(text.encode()).hexdigest()[:8].upper()


def cycle_fingerprint(nodes: list[str]) -> str:
    """FP = MD5(min(lexicographic rotations)) so A->B->C and B->C->A collapse to one key."""
    if nodes and nodes[0] == nodes[-1]:
        nodes = nodes[:-1]
    rotations = ["|".join(nodes[i:] + nodes[:i]) for i in range(len(nodes))]
    return f"FP-CIRC-{md5_8(min(rotations))}"


def pattern_fingerprint(prefix: str, parts: list[str]) -> str:
    return f"FP-{prefix}-{md5_8('|'.join(parts))}"


def risk_tier(score: float) -> str:
    if score >= 86:
        return "CRITICAL"
    if score >= 61:
        return "HIGH"
    if score >= 31:
        return "MEDIUM"
    return "LOW"


def clean(doc: Any) -> Any:
    """Strip Mongo _id and render datetimes as ISO-8601 UTC ('Z') recursively."""
    if isinstance(doc, list):
        return [clean(d) for d in doc]
    if isinstance(doc, dict):
        return {k: clean(v) for k, v in doc.items() if k not in ("_id", "password_hash")}
    if isinstance(doc, datetime):
        return naive_utc(doc).isoformat(timespec="seconds") + "Z"
    return doc


def hours_between(a: datetime, b: datetime) -> float:
    return round(abs((b - a).total_seconds()) / 3600, 2)
