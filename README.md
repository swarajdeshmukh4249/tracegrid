# TraceGrid — AML Fraud Detection & Investigation

Two portals on one engine:

- **FIU Investigator Portal** (`/fiu`): a dark analyst console with a dashboard, fraud cases, graph intelligence, a transaction ledger and an accounts directory.
- **GridBank NetBanking** (`/bank`): the customer portal for login, registration, transfers and the passbook.

Every transfer is written to MongoDB, mirrored to the transfer graph (Neo4j, or a MongoDB fallback) and checked by the real-time cycle hook as soon as it is made.

## Run it

Requires MongoDB on `localhost:27017`, Python 3.11+ and Node 18+.

```bash
# backend (port 8100)
cd backend
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python seed_data.py            # wipes & reseeds the `tracegrid` DB
.venv/bin/uvicorn app.main:app --port 8100

# frontend (port 5190, proxies /api -> 8100)
cd frontend
npm install
npm run dev
```

Open http://localhost:5190. API docs: http://localhost:8100/docs

### Optional Neo4j

```bash
export NEO4J_URI=bolt://localhost:7687 NEO4J_USER=neo4j NEO4J_PASSWORD=...
```

Without Neo4j, edges are kept in MongoDB (`graph_edges`) and transactions show `PENDING` sync. When Neo4j becomes reachable, the daemon replays the pending transactions.

## Demo: live circular-routing detection

1. Go to NetBanking and use 1-click login as **Rohan (ACC-1001)**. Send ₹1,00,000 to **ACC-1002**.
2. As **Alice (ACC-1002)**, send ₹98,000 to **ACC-1004**.
3. As **David (ACC-1004)**, send ₹97,000 to **ACC-1005**.
4. As **Tanvi (ACC-1005)**, send ₹95,000 to **ACC-1001**.

The fourth transfer closes the loop. The hook opens a CRITICAL `CIRCULAR_ROUTING` case, flags all four transactions and raises every account's risk to 90. You can see the case under FIU → Fraud Cases.

All demo passwords are `demo123`.

## Detection rules (`backend/app/services/detection.py`)

| Rule | Logic | Risk |
|---|---|---|
| RULE-CIRCULAR-01 | 3–6 hop loop within 72h, closing amount ≥75% of the opening amount, canonical rotation MD5 fingerprint | CRITICAL, floor 90 |
| RULE-SMURFING-02 | Fan-out to ≥3 mules within 24h, which forward ≥70% into one recipient | HIGH/CRITICAL, +25 |
| RULE-VELOCITY-03 | >5 outbound transfers within 60 min | MEDIUM/HIGH, +20 |
| RULE-RAPID-04 | Intermediary forwards ≥85% within 120 min | HIGH, +20 |

Only the circular rule runs in real time. The batch engine runs all four rules every 15 minutes and on demand: **Run detection** in the top bar, or `POST /api/engine/run`.

## Simulation daemon (`daily_case_service.py`)

The daemon adds 8 cases per local day, one per 3-hour slot (01:30, 04:30, … 22:30). It only inserts new cases; it never modifies investigator or real-time cases. `POST /api/fraud-cases/generate` creates one case on demand.

## Case workflow

`PATCH /api/fraud-cases/{id}/status` requires `current_version` and a note. A stale version returns **409**, and the drawer offers to load the latest version.
