"""Dual-write graph layer.

Every transfer is mirrored into the MongoDB `graph_edges` collection (always), and into
Neo4j as (:Account)-[:TRANSFERRED]->(:Account) when Neo4j is configured and reachable.
If Neo4j is down, transfers never fail: the transaction stays `graph_sync_status=PENDING`
and is replayed by `resync_pending()` once the driver reconnects.
"""
from __future__ import annotations

import logging
import threading
from collections import deque
from typing import Any

from ..config import settings
from ..db import accounts, graph_edges, transactions
from ..utils import clean, risk_tier

log = logging.getLogger("tracegrid.graph")


class GraphStore:
    def __init__(self) -> None:
        self.driver = None
        self.connected = False
        self._lock = threading.Lock()

    # -- connection ---------------------------------------------------------
    def connect(self) -> bool:
        if not settings.NEO4J_URI:
            self.connected = False
            return False
        try:
            from neo4j import GraphDatabase

            self.driver = GraphDatabase.driver(
                settings.NEO4J_URI, auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD)
            )
            self.driver.verify_connectivity()
            with self.driver.session() as s:
                s.run(
                    "CREATE CONSTRAINT account_id IF NOT EXISTS "
                    "FOR (a:Account) REQUIRE a.account_id IS UNIQUE"
                )
            self.connected = True
            log.info("Neo4j connected at %s", settings.NEO4J_URI)
        except Exception as exc:  # noqa: BLE001 - any driver failure means fallback
            log.warning("Neo4j unavailable (%s); using MongoDB graph fallback", exc)
            self.connected = False
        return self.connected

    def close(self) -> None:
        if self.driver:
            self.driver.close()

    @property
    def backend(self) -> str:
        return "neo4j" if self.connected else "mongodb-fallback"

    # -- writes ---------------------------------------------------------------
    def _mongo_edge(self, txn: dict[str, Any]) -> None:
        graph_edges.update_one(
            {"sender_id": txn["sender_id"], "receiver_id": txn["receiver_id"]},
            {
                "$inc": {"txn_count": 1, "total_amount": float(txn["amount"])},
                "$set": {"last_txn_id": txn["transaction_id"], "last_timestamp": txn["timestamp"]},
                "$setOnInsert": {"flagged": False, "first_timestamp": txn["timestamp"]},
            },
            upsert=True,
        )

    def _neo4j_edge(self, txn: dict[str, Any]) -> None:
        with self.driver.session() as s:
            s.run(
                """
                MERGE (a:Account {account_id: $sender})
                MERGE (b:Account {account_id: $receiver})
                MERGE (a)-[r:TRANSFERRED]->(b)
                  ON CREATE SET r.txn_count = 0, r.total_amount = 0.0, r.flagged = false
                SET r.txn_count = r.txn_count + 1,
                    r.total_amount = r.total_amount + $amount,
                    r.last_txn_id = $txn_id,
                    r.last_timestamp = $ts
                """,
                sender=txn["sender_id"],
                receiver=txn["receiver_id"],
                amount=float(txn["amount"]),
                txn_id=txn["transaction_id"],
                ts=txn["timestamp"].isoformat(),
            )

    def sync_transaction(self, txn: dict[str, Any], mirror: bool = True) -> str:
        """Write the edge; returns the resulting graph_sync_status."""
        if mirror:
            self._mongo_edge(txn)
        status = "PENDING"
        if self.connected:
            try:
                self._neo4j_edge(txn)
                status = "SYNCED"
            except Exception as exc:  # noqa: BLE001
                log.warning("Neo4j write failed, marking PENDING: %s", exc)
                self.connected = False
        transactions.update_one(
            {"transaction_id": txn["transaction_id"]}, {"$set": {"graph_sync_status": status}}
        )
        return status

    def mark_flagged(self, pairs: list[tuple[str, str]]) -> None:
        for s, r in pairs:
            graph_edges.update_one({"sender_id": s, "receiver_id": r}, {"$set": {"flagged": True}})
        if self.connected:
            try:
                with self.driver.session() as s:
                    s.run(
                        "UNWIND $pairs AS p MATCH (a:Account {account_id: p[0]})-[r:TRANSFERRED]->"
                        "(b:Account {account_id: p[1]}) SET r.flagged = true",
                        pairs=[list(p) for p in pairs],
                    )
            except Exception:  # noqa: BLE001
                self.connected = False

    def resync_pending(self, limit: int = 500) -> int:
        if not settings.NEO4J_URI:
            return 0
        if not self.connected and not self.connect():
            return 0
        with self._lock:
            n = 0
            for txn in transactions.find({"graph_sync_status": "PENDING"}).limit(limit):
                if self.sync_transaction(txn, mirror=False) == "SYNCED":
                    n += 1
                else:
                    break
            return n

    # -- reads ----------------------------------------------------------------
    def subgraph(self, account_id: str | None, hops: int = 2, limit: int = 220) -> dict[str, Any]:
        edges: list[dict[str, Any]] = []
        if account_id:
            seen = {account_id}
            frontier = deque([(account_id, 0)])
            edge_keys: set[tuple[str, str]] = set()
            while frontier and len(edge_keys) < limit:
                node, depth = frontier.popleft()
                if depth >= hops:
                    continue
                for e in graph_edges.find(
                    {"$or": [{"sender_id": node}, {"receiver_id": node}]}
                ).sort("total_amount", -1).limit(40):
                    key = (e["sender_id"], e["receiver_id"])
                    if key not in edge_keys:
                        edge_keys.add(key)
                        edges.append(e)
                    other = e["receiver_id"] if e["sender_id"] == node else e["sender_id"]
                    if other not in seen:
                        seen.add(other)
                        frontier.append((other, depth + 1))
        else:
            # Overview: suspicious corridors first, then the heaviest flows.
            edges = list(graph_edges.find({"flagged": True}).sort("last_timestamp", -1).limit(limit // 2))
            keys = {(e["sender_id"], e["receiver_id"]) for e in edges}
            for e in graph_edges.find({"flagged": False}).sort("total_amount", -1).limit(limit // 2):
                if (e["sender_id"], e["receiver_id"]) not in keys:
                    edges.append(e)

        node_ids = {account_id} if account_id else set()
        for e in edges:
            node_ids.update((e["sender_id"], e["receiver_id"]))
        accts = {
            a["account_id"]: a
            for a in accounts.find(
                {"account_id": {"$in": list(node_ids)}},
                {"account_id": 1, "customer_name": 1, "risk_score": 1, "status": 1, "account_type": 1},
            )
        }
        centrality = _pagerank(edges)

        nodes = []
        for nid in node_ids:
            a = accts.get(nid, {})
            score = a.get("risk_score", 0)
            nodes.append(
                {
                    "id": nid,
                    "label": a.get("customer_name", nid),
                    "risk_score": score,
                    "risk_level": risk_tier(score),
                    "status": a.get("status", "ACTIVE"),
                    "account_type": a.get("account_type"),
                    "centrality": round(centrality.get(nid, 0.0), 4),
                    "is_focus": nid == account_id,
                }
            )
        return {
            "nodes": nodes,
            "edges": [
                {
                    "id": f"{e['sender_id']}->{e['receiver_id']}",
                    "source": e["sender_id"],
                    "target": e["receiver_id"],
                    "amount": round(e.get("total_amount", 0.0), 2),
                    "txn_count": e.get("txn_count", 0),
                    "last_timestamp": clean(e.get("last_timestamp")),
                    "suspicious": bool(e.get("flagged")),
                }
                for e in edges
            ],
            "backend": self.backend,
        }


def _pagerank(edges: list[dict[str, Any]]) -> dict[str, float]:
    """NetworkX PageRank (power iteration, no SciPy needed) used to size graph nodes."""
    if not edges:
        return {}
    import networkx as nx

    g = nx.DiGraph()
    for e in edges:
        g.add_edge(e["sender_id"], e["receiver_id"], weight=e.get("total_amount", 1.0))
    try:
        return nx.pagerank(g, weight="weight", max_iter=200)
    except Exception:  # noqa: BLE001 - convergence/optional-dependency edge cases
        deg = dict(g.degree())
        top = max(deg.values()) or 1
        return {n: d / top / g.number_of_nodes() for n, d in deg.items()}


graph_store = GraphStore()
