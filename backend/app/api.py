"""REST API: auth, accounts, transactions, dashboard, fraud cases, graph, engine."""
from __future__ import annotations

import re
import secrets
from collections import Counter, defaultdict
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from .db import accounts, fraud_cases, fraud_logs, transactions
from .models import CaseStatusUpdate, GoogleLoginRequest, LoginRequest, RegisterRequest, TransactionCreate
from .services.audit import log_event
from .services.cases import PATTERNS
from .services.daily_case_service import daily_service, generate_simulated_case
from .services.detection import run_detection_engine
from .services.graph_store import graph_store
from .services.security import hash_password, verify_password
from .services.transactions import create_transaction
from .utils import clean, resolve_range, risk_tier, server_tz_offset_minutes, utcnow

router = APIRouter(prefix="/api")

CUSTOMER_FIRST = {"$cond": [{"$regexMatch": {"input": "$account_id", "regex": "^ACC-"}}, 0, 1]}


def public_account(acc: dict[str, Any]) -> dict[str, Any]:
    out = clean(acc)
    out["risk_level"] = risk_tier(acc.get("risk_score", 0))
    out["balance"] = round(acc.get("balance", 0.0), 2)
    return out


def _range_q(field: str, s, e) -> dict[str, Any]:
    return {field: {"$gte": s, "$lt": e}} if s else {}


# ---------------------------------------------------------------------------
# Auth & registration
# ---------------------------------------------------------------------------
@router.post("/auth/login")
def login(body: LoginRequest):
    ident = body.login_id.strip()
    acc = accounts.find_one(
        {"$or": [{"account_id": ident.upper()}, {"login_id": ident.lower()}, {"email": ident.lower()}]}
    )
    if not acc or not verify_password(body.password, acc.get("password_hash")):
        raise HTTPException(401, "Invalid credentials. Check your Login ID / Account ID and password.")
    return {"account": public_account(acc), "session": secrets.token_urlsafe(24)}


def _next_account_id() -> str:
    nums = [
        int(a["account_id"].split("-")[1])
        for a in accounts.find({"account_id": {"$regex": r"^ACC-\d+$"}}, {"account_id": 1})
    ]
    return f"ACC-{max(nums, default=1000) + 1}"


def _insert_account(doc: dict[str, Any]) -> dict[str, Any]:
    for _ in range(5):
        doc["account_id"] = _next_account_id()
        try:
            accounts.insert_one(doc)
            return doc
        except DuplicateKeyError as exc:
            if "login_id" in str(exc):
                raise HTTPException(409, "That Login ID is already taken.") from exc
    raise HTTPException(500, "Could not allocate an account number, please retry.")


@router.post("/auth/google")
def google_login(body: GoogleLoginRequest):
    email = body.email.strip().lower()
    acc = accounts.find_one({"email": email})
    if not acc:
        base = re.sub(r"[^a-z0-9._-]", "", email.split("@")[0]) or "user"
        login_id, n = base, 1
        while accounts.find_one({"login_id": login_id}):
            n += 1
            login_id = f"{base}{n}"
        now = utcnow()
        acc = _insert_account(
            {
                "customer_name": body.customer_name.strip(),
                "login_id": login_id,
                "email": email,
                "account_type": "SAVINGS",
                "balance": 10_000.0,
                "risk_score": 10,
                "status": "ACTIVE",
                "kyc_status": "PENDING",
                "version": 0,
                "password_hash": hash_password(secrets.token_urlsafe(16)),
                "created_at": now,
            }
        )
        log_event("ACCOUNT_REGISTERED", "INFO", {"account_id": acc["account_id"], "via": "google"})
    return {"account": public_account(acc), "session": secrets.token_urlsafe(24)}


@router.post("/accounts", status_code=201)
def register(body: RegisterRequest):
    login_id = body.login_id.lower()
    if accounts.find_one({"login_id": login_id}):
        raise HTTPException(409, "That Login ID is already taken.")
    email = (body.email or f"{login_id}@tracegrid.bank").strip().lower()
    now = utcnow()
    acc = _insert_account(
        {
            "customer_name": body.full_name,
            "login_id": login_id,
            "email": email,
            "account_type": body.account_type,
            "balance": round(body.initial_deposit, 2),
            "risk_score": 10,
            "status": "ACTIVE",
            "kyc_status": "PENDING",
            "version": 0,
            "password_hash": hash_password(body.password),
            "created_at": now,
        }
    )
    log_event("ACCOUNT_REGISTERED", "INFO", {"account_id": acc["account_id"], "account_type": body.account_type})
    return {"account": public_account(acc)}


# ---------------------------------------------------------------------------
# Accounts
# ---------------------------------------------------------------------------
@router.get("/accounts")
def list_accounts(
    search: str | None = None,
    risk_level: str | None = None,
    status: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=500),
):
    q: dict[str, Any] = {}
    if search:
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        q["$or"] = [{"account_id": rx}, {"customer_name": rx}, {"login_id": rx}]
    if status and status != "ALL":
        q["status"] = status
    bounds = {"LOW": (0, 31), "MEDIUM": (31, 61), "HIGH": (61, 86), "CRITICAL": (86, 101)}
    if risk_level in bounds:
        lo, hi = bounds[risk_level]
        q["risk_score"] = {"$gte": lo, "$lt": hi}
    total = accounts.count_documents(q)
    rows = accounts.aggregate(
        [
            {"$match": q},
            {"$addFields": {"_cust": CUSTOMER_FIRST}},
            {"$sort": {"_cust": 1, "risk_score": -1, "account_id": 1}},
            {"$skip": (page - 1) * page_size},
            {"$limit": page_size},
            {"$project": {"_cust": 0, "password_hash": 0}},
        ]
    )
    return {"items": [public_account(a) for a in rows], "total": total, "page": page, "page_size": page_size}


@router.get("/accounts/directory")
def account_directory():
    """Lightweight recipient list for transfers: customer (ACC-*) accounts first."""
    rows = accounts.aggregate(
        [
            {"$match": {"status": {"$ne": "FROZEN"}}},
            {"$addFields": {"_cust": CUSTOMER_FIRST}},
            {"$sort": {"_cust": 1, "account_id": 1}},
            {"$project": {"_id": 0, "account_id": 1, "customer_name": 1, "account_type": 1}},
        ]
    )
    return {"items": list(rows)}


@router.get("/accounts/{account_id}")
def account_detail(account_id: str):
    acc = accounts.find_one({"account_id": account_id.upper()})
    if not acc:
        raise HTTPException(404, "Account not found")
    aid = acc["account_id"]
    agg = list(
        transactions.aggregate(
            [
                {"$match": {"$or": [{"sender_id": aid}, {"receiver_id": aid}]}},
                {
                    "$group": {
                        "_id": {"dir": {"$cond": [{"$eq": ["$sender_id", aid]}, "out", "in"]}, "mode": "$mode"},
                        "count": {"$sum": 1},
                        "volume": {"$sum": "$amount"},
                        "flagged": {"$sum": {"$cond": ["$flagged", 1, 0]}},
                    }
                },
            ]
        )
    )
    stats = {"inflow": 0.0, "outflow": 0.0, "txn_in": 0, "txn_out": 0, "flagged_txns": 0}
    modes: dict[str, dict[str, float]] = defaultdict(lambda: {"count": 0, "volume": 0.0})
    for row in agg:
        d = row["_id"]["dir"]
        stats["inflow" if d == "in" else "outflow"] += row["volume"]
        stats["txn_in" if d == "in" else "txn_out"] += row["count"]
        stats["flagged_txns"] += row["flagged"]
        modes[row["_id"]["mode"]]["count"] += row["count"]
        modes[row["_id"]["mode"]]["volume"] += row["volume"]
    stats["counterparties"] = len(
        set(transactions.distinct("receiver_id", {"sender_id": aid}))
        | set(transactions.distinct("sender_id", {"receiver_id": aid}))
    )
    cases = list(fraud_cases.find({"accounts": aid}, {"_id": 0, "analyst_notes": 0}).sort("created_at", -1).limit(50))
    risk_factors = [
        {
            "case_id": c["case_id"],
            "rule": c["detection_rule"],
            "pattern": c["pattern_type"],
            "penalty": c.get("risk_penalty", 0),
            "kind": "floor" if c["pattern_type"] == "CIRCULAR_ROUTING" else "additive",
            "status": c["status"],
            "created_at": c["created_at"],
        }
        for c in cases
    ]
    recent = list(
        transactions.find({"$or": [{"sender_id": aid}, {"receiver_id": aid}]}, {"_id": 0})
        .sort("timestamp", -1)
        .limit(20)
    )
    return {
        "account": public_account(acc),
        "stats": {k: round(v, 2) if isinstance(v, float) else v for k, v in stats.items()},
        "mode_breakdown": [{"mode": m, **v} for m, v in sorted(modes.items())],
        "risk_factors": clean(risk_factors),
        "cases": clean(cases),
        "recent_transactions": clean(recent),
    }


# ---------------------------------------------------------------------------
# Transactions
# ---------------------------------------------------------------------------
@router.post("/transactions", status_code=201)
def post_transaction(body: TransactionCreate):
    return create_transaction(body)


@router.get("/transactions")
def list_transactions(
    account_id: str | None = None,
    direction: str = "ALL",
    status: str = "ALL",
    mode: str | None = None,
    search: str | None = None,
    date: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    tz_offset: int | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
):
    clauses: list[dict[str, Any]] = []
    if account_id:
        aid = account_id.upper()
        if direction == "SENT":
            clauses.append({"sender_id": aid})
        elif direction == "RECEIVED":
            clauses.append({"receiver_id": aid})
        else:
            clauses.append({"$or": [{"sender_id": aid}, {"receiver_id": aid}]})
    if status in ("FLAGGED", "CYCLIC"):
        clauses.append({"flagged": True})
    elif status in ("CLEAN", "NORMAL"):
        clauses.append({"flagged": {"$ne": True}})
    if mode and mode != "ALL":
        clauses.append({"mode": mode})
    if search:
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        named = [a["account_id"] for a in accounts.find({"customer_name": rx}, {"account_id": 1}).limit(50)]
        clauses.append(
            {
                "$or": [
                    {"transaction_id": rx},
                    {"sender_id": rx},
                    {"receiver_id": rx},
                    {"sender_id": {"$in": named}},
                    {"receiver_id": {"$in": named}},
                ]
            }
        )
    s, e = resolve_range(date, start_date, end_date, tz_offset)
    if s:
        clauses.append(_range_q("timestamp", s, e))
    q = {"$and": clauses} if clauses else {}
    total = transactions.count_documents(q)
    rows = list(transactions.find(q, {"_id": 0}).sort("timestamp", -1).skip((page - 1) * page_size).limit(page_size))
    ids = {r["sender_id"] for r in rows} | {r["receiver_id"] for r in rows}
    names = {a["account_id"]: a["customer_name"] for a in accounts.find({"account_id": {"$in": list(ids)}}, {"account_id": 1, "customer_name": 1})}
    for r in rows:
        r["sender_name"] = names.get(r["sender_id"], r["sender_id"])
        r["receiver_name"] = names.get(r["receiver_id"], r["receiver_id"])
    return {"items": clean(rows), "total": total, "page": page, "page_size": page_size}


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------
@router.get("/dashboard/summary")
def dashboard_summary(
    date: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    tz_offset: int | None = None,
):
    tz = server_tz_offset_minutes() if tz_offset is None else tz_offset
    s, e = resolve_range(date, start_date, end_date, tz)
    case_q, txn_q = _range_q("created_at", s, e), _range_q("timestamp", s, e)
    cases = list(fraud_cases.find(case_q, {"_id": 0, "analyst_notes": 0}).sort("created_at", -1))
    circular = [c for c in cases if c["pattern_type"] == "CIRCULAR_ROUTING"]
    status_counts = Counter(c["status"] for c in cases)

    patterns = []
    for p, rule in PATTERNS.items():
        sub = [c for c in cases if c["pattern_type"] == p]
        patterns.append({"pattern": p, "rule": rule, "count": len(sub), "volume": round(sum(c["total_volume"] for c in sub), 2)})

    buckets = {b: 0 for b in ("LOW", "MEDIUM", "HIGH", "CRITICAL")}
    for row in accounts.aggregate(
        [{"$bucket": {"groupBy": "$risk_score", "boundaries": [0, 31, 61, 86, 1000], "default": "LOW", "output": {"n": {"$sum": 1}}}}]
    ):
        key = {0: "LOW", 31: "MEDIUM", 61: "HIGH", 86: "CRITICAL"}.get(row["_id"], "LOW")
        buckets[key] += row["n"]

    # 14-day trend (local days) ending at the selected end date or today
    end_utc = e or (utcnow() + timedelta(minutes=0))
    trend_start = end_utc - timedelta(days=14)
    per_day: dict[str, dict[str, int]] = defaultdict(lambda: {"cases": 0, "critical": 0})
    for c in fraud_cases.find({"created_at": {"$gte": trend_start, "$lt": end_utc}}, {"created_at": 1, "risk_level": 1}):
        d = (c["created_at"] - timedelta(minutes=tz)).date().isoformat()
        per_day[d]["cases"] += 1
        per_day[d]["critical"] += c["risk_level"] == "CRITICAL"
    trend = []
    for i in range(13, -1, -1):
        d = ((end_utc - timedelta(seconds=1)) - timedelta(minutes=tz) - timedelta(days=i)).date().isoformat()
        trend.append({"date": d, **per_day.get(d, {"cases": 0, "critical": 0})})

    logs = list(fraud_logs.find(_range_q("timestamp", s, e), {"_id": 0}).sort("timestamp", -1).limit(25))
    return {
        "range": {"start": clean(s), "end": clean(e)},
        "metrics": {
            "total_transactions": transactions.count_documents(txn_q),
            "suspicious_cycles": len(circular),
            "accounts_in_cycles": len({a for c in circular for a in c["accounts"]}),
            "total_laundering_volume": round(sum(c["total_volume"] for c in cases), 2),
            "flagged_transactions": transactions.count_documents({**txn_q, "flagged": True}),
            "total_cases": len(cases),
            "open_cases": status_counts.get("Open", 0),
            "investigating_cases": status_counts.get("Investigating", 0),
            "resolved_cases": status_counts.get("Resolved", 0),
            "high_critical_accounts": accounts.count_documents({"risk_score": {"$gte": 61}}),
            "total_accounts": accounts.count_documents({}),
        },
        "case_triage": {k: status_counts.get(k, 0) for k in ("Open", "Investigating", "Resolved")},
        "pattern_distribution": patterns,
        "risk_brackets": [{"tier": k, "count": v} for k, v in buckets.items()],
        "trend": trend,
        "recent_cases": clean(cases[:8]),
        "audit_logs": clean(logs),
        "system": system_status(),
    }


def system_status() -> dict[str, Any]:
    return {
        "graph_backend": graph_store.backend,
        "pending_graph_sync": transactions.count_documents({"graph_sync_status": "PENDING"}),
        "daemon_alive": daily_service.is_alive(),
        "daemon_last_tick": clean(daily_service.last_tick),
    }


@router.get("/system/health")
def health():
    return {"ok": True, **system_status()}


# ---------------------------------------------------------------------------
# Fraud cases
# ---------------------------------------------------------------------------
@router.get("/fraud-cases")
def list_cases(
    status: str | None = None,
    risk_level: str | None = None,
    pattern_type: str | None = None,
    date: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    tz_offset: int | None = None,
    search: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(100, ge=1, le=500),
):
    s, e = resolve_range(date, start_date, end_date, tz_offset)
    base: dict[str, Any] = _range_q("created_at", s, e)
    if risk_level and risk_level != "ALL":
        base["risk_level"] = risk_level
    if pattern_type and pattern_type != "ALL":
        base["pattern_type"] = pattern_type
    if search:
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        base["$or"] = [{"case_id": rx}, {"accounts": rx}, {"transactions": rx}, {"cycle_fingerprint": rx}, {"reason": rx}]
    counts = Counter(c["status"] for c in fraud_cases.find(base, {"status": 1}))
    q = dict(base)
    if status and status != "ALL":
        q["status"] = status
    total = fraud_cases.count_documents(q)
    rows = list(fraud_cases.find(q, {"_id": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size))
    return {
        "items": clean(rows),
        "total": total,
        "status_counts": {"ALL": sum(counts.values()), **{k: counts.get(k, 0) for k in ("Open", "Investigating", "Resolved")}},
    }


@router.get("/fraud-cases/daily-stats")
def daily_stats(tz_offset: int | None = None):
    tz = server_tz_offset_minutes() if tz_offset is None else tz_offset
    local_today = (utcnow() - timedelta(minutes=tz)).date()

    def stats_for(day) -> dict[str, Any]:
        s, e = resolve_range(day.isoformat(), None, None, tz)
        c = Counter(x["status"] for x in fraud_cases.find({"created_at": {"$gte": s, "$lt": e}}, {"status": 1}))
        return {"date": day.isoformat(), "total": sum(c.values()), **{k: c.get(k, 0) for k in ("Open", "Investigating", "Resolved")}}

    total = Counter(x["status"] for x in fraud_cases.find({}, {"status": 1}))
    return {
        "today": stats_for(local_today),
        "yesterday": stats_for(local_today - timedelta(days=1)),
        "total": {"total": sum(total.values()), **{k: total.get(k, 0) for k in ("Open", "Investigating", "Resolved")}},
    }


@router.post("/fraud-cases/generate", status_code=201)
def generate_case(pattern: str | None = None):
    if pattern and pattern not in PATTERNS:
        raise HTTPException(400, f"pattern must be one of {list(PATTERNS)}")
    for _ in range(3):  # retry on the rare fingerprint collision
        case = generate_simulated_case(pattern=pattern, source="SIMULATED_MANUAL")
        if case:
            return {"case": clean(case)}
    raise HTTPException(500, "Simulation produced a duplicate pattern; try again.")


@router.get("/fraud-cases/{case_id}")
def case_detail(case_id: str):
    case = fraud_cases.find_one({"case_id": case_id}, {"_id": 0})
    if not case:
        raise HTTPException(404, "Case not found")
    txmap = {t["transaction_id"]: t for t in transactions.find({"transaction_id": {"$in": case["transactions"]}}, {"_id": 0})}
    txns = [txmap[t] for t in case["transactions"] if t in txmap]
    accts = [
        {**public_account(a)}
        for a in accounts.find({"account_id": {"$in": case["accounts"]}}, {"password_hash": 0})
    ]
    order = {a: i for i, a in enumerate(case["accounts"])}
    accts.sort(key=lambda a: order.get(a["account_id"], 99))
    return {"case": clean(case), "transactions_detail": clean(txns), "accounts_detail": accts}


ALLOWED_TRANSITIONS = {
    "Open": {"Open", "Investigating", "Resolved"},
    "Investigating": {"Investigating", "Resolved", "Open"},
    "Resolved": {"Resolved", "Investigating"},
}


@router.patch("/fraud-cases/{case_id}/status")
def update_case_status(case_id: str, body: CaseStatusUpdate):
    current = fraud_cases.find_one({"case_id": case_id}, {"_id": 0, "status": 1, "version": 1})
    if not current:
        raise HTTPException(404, "Case not found")
    if body.status not in ALLOWED_TRANSITIONS[current["status"]]:
        raise HTTPException(422, f"Cannot move a case from {current['status']} to {body.status}.")
    now = utcnow()
    note = {
        "analyst": body.analyst.strip() or "FIU Analyst",
        "note": body.note.strip(),
        "from_status": current["status"],
        "to_status": body.status,
        "timestamp": now,
    }
    updated = fraud_cases.find_one_and_update(
        {"case_id": case_id, "version": body.current_version},
        {"$set": {"status": body.status, "updated_at": now}, "$inc": {"version": 1}, "$push": {"analyst_notes": note}},
        projection={"_id": 0},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        latest = fraud_cases.find_one({"case_id": case_id}, {"_id": 0})
        log_event("CASE_UPDATE_CONFLICT", "WARNING", {"analyst": note["analyst"], "attempted_version": body.current_version,
                                                       "current_version": latest["version"]}, case_id=case_id)
        raise HTTPException(
            409,
            detail={
                "message": f"Version conflict: this case was updated by another analyst (now v{latest['version']}). "
                           "Review the latest state and retry.",
                "current_version": latest["version"],
                "case": clean(latest),
            },
        )
    log_event("CASE_STATUS_UPDATED", "INFO",
              {"from": note["from_status"], "to": body.status, "analyst": note["analyst"], "version": updated["version"]},
              case_id=case_id)
    return {"case": clean(updated)}


# ---------------------------------------------------------------------------
# Graph & engine
# ---------------------------------------------------------------------------
@router.get("/graph/subgraph")
def subgraph(account_id: str | None = None, hops: int = Query(2, ge=1, le=3), limit: int = Query(220, ge=10, le=600)):
    aid = account_id.strip().upper() if account_id else None
    if aid and not accounts.find_one({"account_id": aid}, {"_id": 1}):
        raise HTTPException(404, f"Account {aid} not found")
    return graph_store.subgraph(aid, hops=hops, limit=limit)


@router.post("/engine/run")
def engine_run(lookback_days: int = Query(14, ge=1, le=90)):
    return {"result": run_detection_engine(lookback_days)}
