import os


class Settings:
    MONGO_URI: str = os.getenv("MONGO_URI", "mongodb://localhost:27017")
    MONGO_DB: str = os.getenv("MONGO_DB", "tracegrid")

    # Neo4j is optional. Leave NEO4J_URI empty to run on the MongoDB graph fallback.
    NEO4J_URI: str = os.getenv("NEO4J_URI", "")
    NEO4J_USER: str = os.getenv("NEO4J_USER", "neo4j")
    NEO4J_PASSWORD: str = os.getenv("NEO4J_PASSWORD", "password")

    # Background daemon
    ENABLE_DAEMON: bool = os.getenv("ENABLE_DAEMON", "1") == "1"
    DAEMON_TICK_SECONDS: int = int(os.getenv("DAEMON_TICK_SECONDS", "60"))
    ENGINE_INTERVAL_SECONDS: int = int(os.getenv("ENGINE_INTERVAL_SECONDS", "900"))

    CORS_ORIGINS: list[str] = os.getenv(
        "CORS_ORIGINS", "http://localhost:5190,http://127.0.0.1:5190"
    ).split(",")


settings = Settings()

# Detection parameters ------------------------------------------------------
CIRCULAR_RULE = {
    "rule": "RULE-CIRCULAR-01",
    "min_hops": 3,
    "max_hops": 6,
    "time_window_hours": 72,
    "amount_variance_tolerance": 0.25,  # final amount must retain >= 75% of the initial
}
SMURFING_RULE = {"rule": "RULE-SMURFING-02", "min_mules": 3, "window_hours": 24, "penalty": 25, "min_forward_ratio": 0.7}
VELOCITY_RULE = {"rule": "RULE-VELOCITY-03", "min_txns": 6, "window_minutes": 60, "penalty": 20}
RAPID_RULE = {"rule": "RULE-RAPID-04", "window_minutes": 120, "forward_ratio": 0.85, "penalty": 20}

CIRCULAR_RISK_FLOOR = 90
