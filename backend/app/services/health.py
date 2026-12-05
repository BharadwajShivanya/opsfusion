"""System health evaluation service."""

import datetime
import time
from app.core.config import settings
from app.db.session import check_db_connection
from app.schemas.health import HealthResponse, ServiceComponentHealth


async def get_system_health() -> HealthResponse:
    """Evaluate database connectivity, core services, and return full health breakdown."""
    start_time = time.perf_counter()
    db_connected = await check_db_connection()
    db_latency = (time.perf_counter() - start_time) * 1000

    db_health = ServiceComponentHealth(
        status="healthy" if db_connected else "unavailable",
        latency_ms=round(db_latency, 2),
        details=("SQLite async engine" if "sqlite" in settings.DATABASE_URL else "PostgreSQL async engine") if db_connected else "Unable to execute query on DB connection",
    )

    overall_status = "healthy" if db_connected else "degraded"

    return HealthResponse(
        status=overall_status,
        version=settings.VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=datetime.datetime.now(datetime.timezone.utc),
        database="connected" if db_connected else "disconnected",
        components={
            "database": db_health,
        },
    )
