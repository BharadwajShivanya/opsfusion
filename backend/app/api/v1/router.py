"""API v1 router assembling all sub-resource routes."""

from fastapi import APIRouter
from app.api.v1.endpoints import (
    actions,
    agent,
    audit,
    aws_cost,
    cloud_security,
    clusters,
    health,
    incidents,
    recommendations,
)

api_v1_router = APIRouter()

api_v1_router.include_router(health.router, tags=["Health"])
api_v1_router.include_router(agent.router, prefix="/agent", tags=["Troubleshooting Agent"])
api_v1_router.include_router(clusters.router, prefix="/clusters", tags=["Clusters"])
api_v1_router.include_router(clusters.connect_router, prefix="/clusters", tags=["Clusters"])
api_v1_router.include_router(incidents.router, prefix="/incidents", tags=["Incidents"])
api_v1_router.include_router(
    recommendations.router, prefix="/recommendations", tags=["Recommendations"]
)
api_v1_router.include_router(actions.router, prefix="/actions", tags=["Actions"])
api_v1_router.include_router(audit.router, prefix="/audit", tags=["Audit"])
api_v1_router.include_router(aws_cost.router, prefix="/aws", tags=["AWS Cost"])
api_v1_router.include_router(cloud_security.router, prefix="/security", tags=["Cloud Security"])
