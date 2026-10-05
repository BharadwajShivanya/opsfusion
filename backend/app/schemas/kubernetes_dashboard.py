"""Safe API response schemas for the live dashboard data."""

from pydantic import BaseModel

from app.schemas.kubernetes_tools import (
    DeploymentOutput,
    EventOutput,
    NamespaceOutput,
    PodOutput,
)


class ClusterOverviewOutput(BaseModel):
    name: str
    status: str = "connected"
    health: str
    kubernetes_version: str | None
    node_count: int
    ready_node_count: int
    namespace_count: int
    total_pods: int
    unhealthy_pod_count: int
    recent_events: list[EventOutput]


class WorkloadsDashboardOutput(BaseModel):
    namespaces: list[NamespaceOutput]
    pods: list[PodOutput]
    deployments: list[DeploymentOutput]
