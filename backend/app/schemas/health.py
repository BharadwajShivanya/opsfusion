"""Health check response schemas."""

import datetime
from typing import Dict, Optional
from pydantic import BaseModel, Field


class ServiceComponentHealth(BaseModel):
    """Component-level health check detail."""
    status: str = Field(..., description="Component status (healthy, degraded, unavailable)")
    latency_ms: Optional[float] = Field(None, description="Check duration in milliseconds")
    details: Optional[str] = Field(None, description="Additional component diagnostic text")


class HealthResponse(BaseModel):
    """System health response payload."""
    status: str = Field(..., description="Overall system health status")
    version: str = Field(..., description="Application semantic version")
    environment: str = Field(..., description="Deployment environment (development, staging, production)")
    timestamp: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.timezone.utc),
        description="Check execution timestamp (UTC)",
    )
    database: str = Field(..., description="Database connectivity status (connected, disconnected)")
    components: Dict[str, ServiceComponentHealth] = Field(
        default_factory=dict, description="Detailed sub-service health breakdowns"
    )
