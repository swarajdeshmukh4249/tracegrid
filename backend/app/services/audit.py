from datetime import datetime
from typing import Any

from ..db import fraud_logs
from ..utils import utcnow


def log_event(
    event: str,
    severity: str = "INFO",
    details: dict[str, Any] | None = None,
    case_id: str | None = None,
    timestamp: datetime | None = None,
) -> None:
    fraud_logs.insert_one(
        {
            "case_id": case_id,
            "event": event,
            "severity": severity,
            "details": details or {},
            "timestamp": timestamp or utcnow(),
        }
    )
