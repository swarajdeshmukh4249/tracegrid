"""Seed TraceGrid with demo customers, a background banking network and case history.

    python seed_data.py            # wipe the tracegrid DB and reseed
    python seed_data.py --days 14  # history depth for transactions / simulated cases
"""
from __future__ import annotations

import argparse
import random
from datetime import datetime, timedelta

from app.db import accounts, db, ensure_indexes, fraud_cases, transactions
from app.services.daily_case_service import ensure_day
from app.services.detection import run_detection_engine
from app.services.graph_store import graph_store
from app.services.security import hash_password
from app.services.transactions import insert_transaction, random_mode
from app.utils import utcnow

DEMO_PASSWORD = "demo123"
DEMO_ACCOUNTS = [
    ("ACC-1001", "Rohan Johnson", "rohan.johnson", "CURRENT", 250_000),
    ("ACC-1002", "Alice Smith", "alice.smith", "SAVINGS", 180_000),
    ("ACC-1003", "Priya Patel", "priya.patel", "SAVINGS", 120_000),
    ("ACC-1004", "David Wilson", "david.wilson", "CURRENT", 300_000),
    ("ACC-1005", "Tanvi Sharma", "tanvi.sharma", "SAVINGS", 150_000),
]
FIRST = ["Aarav", "Vihaan", "Ishaan", "Kabir", "Arjun", "Reyansh", "Ananya", "Diya", "Saanvi", "Meera", "Kavya",
         "Nikhil", "Rahul", "Sneha", "Pooja", "Imran", "Farah", "Joseph", "Neha", "Siddharth", "Varun", "Aditi",
         "Harsh", "Lakshmi", "Gaurav", "Ritika", "Zoya", "Karan", "Simran", "Yash"]
LAST = ["Mehta", "Reddy", "Nair", "Gupta", "Iyer", "Chatterjee", "Kapoor", "Desai", "Joshi", "Bose", "Malhotra",
        "Pillai", "Singh", "Verma", "Shetty", "Agarwal", "Kulkarni", "Thomas", "Banerjee", "Menon"]
BUSINESS = ["Sunrise Traders Pvt Ltd", "Apex Logistics LLP", "Bluewave Exports", "Orion Infra Projects",
            "Greenleaf Agro Co", "Metro Fintech Services", "Zenith Gems & Jewels", "Silverline Realty",
            "Nova Pharma Distributors", "Crescent Overseas", "Vertex Electronics", "Pinnacle Textiles",
            "Harbor Shipping Agency", "Lotus Hospitality", "Quantum Steel Works"]


def seed(days: int, network_size: int, normal_txns: int) -> None:
    for name in ("accounts", "transactions", "fraud_cases", "fraud_logs", "graph_edges"):
        db[name].drop()
    ensure_indexes()
    graph_store.connect()
    now = utcnow()

    pw = hash_password(DEMO_PASSWORD)
    for aid, name, login, kind, bal in DEMO_ACCOUNTS:
        accounts.insert_one({
            "account_id": aid, "customer_name": name, "login_id": login, "email": f"{login}@gmail.com",
            "account_type": kind, "balance": float(bal), "risk_score": random.randint(5, 18), "status": "ACTIVE",
            "kyc_status": "VERIFIED", "version": 0, "password_hash": pw,
            "created_at": now - timedelta(days=400 + random.randint(0, 600)),
        })

    used: set[str] = set()
    biz = list(BUSINESS)
    random.shuffle(biz)
    mule_count = max(12, network_size // 5)
    for i in range(network_size):
        aid = f"NET-{2001 + i}"
        if biz and random.random() < 0.15:
            name, kind = biz.pop(), "CURRENT"
        else:
            while True:
                name = f"{random.choice(FIRST)} {random.choice(LAST)}"
                if name not in used:
                    break
            kind = random.choice(["SAVINGS", "SAVINGS", "CURRENT"])
        used.add(name)
        mule = i < mule_count
        status = "ACTIVE"
        if mule and random.random() < 0.25:
            status = random.choice(["SUSPENDED", "FROZEN"])
        accounts.insert_one({
            "account_id": aid, "customer_name": name, "account_type": kind,
            "balance": float(round(random.uniform(15_000, 2_500_000), -2)),
            "risk_score": random.randint(30, 58) if mule else int(random.triangular(0, 55, 10)),
            "status": status, "kyc_status": random.choice(["VERIFIED", "VERIFIED", "VERIFIED", "PENDING"]),
            "version": 0, "mule_pool": mule, "created_at": now - timedelta(days=random.randint(60, 1500)),
        })

    # Background "clean" banking activity. Demo customers only trade with one-directional
    # counterparties (employers pay in, merchants get paid) so they start outside any loop and
    # can demo the real-time cycle hook from a clean slate.
    net_normal = [a["account_id"] for a in accounts.find(
        {"status": "ACTIVE", "mule_pool": False}, {"account_id": 1})]
    random.shuffle(net_normal)
    employers, merchants, peers = net_normal[:4], net_normal[4:12], net_normal[12:]
    accounts.update_many({"account_id": {"$in": employers}}, {"$set": {"role": "EMPLOYER"}})
    accounts.update_many({"account_id": {"$in": merchants}}, {"$set": {"role": "MERCHANT"}})
    mules_active = [a["account_id"] for a in accounts.find({"status": "ACTIVE", "mule_pool": True}, {"account_id": 1})]
    network = peers + mules_active
    customers = [d[0] for d in DEMO_ACCOUNTS]
    start = now - timedelta(days=days)

    def ts() -> datetime:
        return start + timedelta(seconds=random.uniform(0, days * 86400 - 600))

    for _ in range(normal_txns):
        roll = random.random()
        if roll < 0.08:
            s, r, amount = random.choice(employers), random.choice(customers), float(round(random.uniform(25_000, 140_000), -2))
        elif roll < 0.2:
            s, r = random.choice(customers), random.choice(merchants)
            amount = float(round(random.uniform(150, 9_000), -1))
        elif roll < 0.26:
            s, r = random.choice(network), random.choice(merchants)
            amount = float(round(random.uniform(200, 15_000), -1))
        else:
            s, r = random.sample(network, 2)
            amount = max(100.0, min(float(round(random.lognormvariate(8.6, 1.1), -1)), 450_000.0))
        insert_transaction(s, r, amount, random_mode(amount), ts())

    # Historical simulated cases: 8 per day, staggered every 3 hours (local time).
    today = datetime.now().date()
    for d in range(days - 1, 0, -1):
        ensure_day(today - timedelta(days=d), historical=True)
    ensure_day(today, upto_local=datetime.now())

    print("Running detection engine over seeded history...")
    print("  ", run_detection_engine(lookback_days=days, backdate=True))
    print(
        f"Seeded {accounts.count_documents({})} accounts, {transactions.count_documents({})} transactions, "
        f"{fraud_cases.count_documents({})} fraud cases."
    )
    print(f"Demo customer logins: rohan.johnson / alice.smith / priya.patel / david.wilson / tanvi.sharma "
          f"(password: {DEMO_PASSWORD})")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=14)
    ap.add_argument("--network", type=int, default=120)
    ap.add_argument("--txns", type=int, default=1100)
    args = ap.parse_args()
    seed(args.days, args.network, args.txns)
