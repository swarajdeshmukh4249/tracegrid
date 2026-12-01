from pymongo import ASCENDING, DESCENDING, MongoClient

from .config import settings

client = MongoClient(settings.MONGO_URI, tz_aware=False, serverSelectionTimeoutMS=5000)
db = client[settings.MONGO_DB]

accounts = db["accounts"]
transactions = db["transactions"]
fraud_cases = db["fraud_cases"]
fraud_logs = db["fraud_logs"]
graph_edges = db["graph_edges"]  # MongoDB mirror / fallback for the Neo4j TRANSFERRED graph


def ensure_indexes() -> None:
    accounts.create_index("account_id", unique=True)
    accounts.create_index("login_id", unique=True, sparse=True)
    accounts.create_index("email", sparse=True)
    accounts.create_index([("risk_score", DESCENDING)])

    transactions.create_index("transaction_id", unique=True)
    transactions.create_index([("sender_id", ASCENDING), ("timestamp", DESCENDING)])
    transactions.create_index([("receiver_id", ASCENDING), ("timestamp", DESCENDING)])
    transactions.create_index([("timestamp", DESCENDING)])
    transactions.create_index("graph_sync_status")

    fraud_cases.create_index("case_id", unique=True)
    fraud_cases.create_index("cycle_fingerprint")
    fraud_cases.create_index([("created_at", DESCENDING)])
    fraud_cases.create_index("transactions")
    fraud_cases.create_index("accounts")
    fraud_cases.create_index([("source", ASCENDING), ("sim_day", ASCENDING), ("sim_slot", ASCENDING)])

    fraud_logs.create_index([("timestamp", DESCENDING)])
    graph_edges.create_index([("sender_id", ASCENDING), ("receiver_id", ASCENDING)], unique=True)
    graph_edges.create_index("receiver_id")
