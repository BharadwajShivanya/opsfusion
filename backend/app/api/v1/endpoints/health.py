"""Health check endpoint."""

from fastapi import APIRouter
from app.schemas.health import HealthResponse
from app.services.health import get_system_health

router = APIRouter()


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="System Health & Readiness",
    description="Returns service status, database connectivity, and component telemetry.",
)
async def check_health() -> HealthResponse:
    """Evaluate and return platform health status."""
    return await get_system_health()
