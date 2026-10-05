"""Root API Router assembling root health and versioned v1 routes."""

from fastapi import APIRouter
from app.api.v1.endpoints.health import check_health
from app.api.v1.router import api_v1_router
from app.api.v1.endpoints.clusters import connect_router
from app.core.config import settings
from app.schemas.health import HealthResponse

api_router = APIRouter()

# User requirement: GET /api/health
api_router.add_api_route(
    "/health",
    endpoint=check_health,
    methods=["GET"],
    response_model=HealthResponse,
    tags=["Health"],
    summary="Platform Health Status",
)

# API Version 1
api_router.include_router(api_v1_router, prefix="/v1")
# Stable Phase 3 endpoint requested by the client.
api_router.include_router(connect_router, prefix="/clusters", tags=["Clusters"])
