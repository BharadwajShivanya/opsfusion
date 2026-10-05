"""Typed inputs and safe outputs for the read-only Kubernetes tools."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class EmptyToolInput(BaseModel):
    """Input for tools that need no arguments."""


class NamespaceInput(BaseModel):
    namespace: str = Field(min_length=1, max_length=253)


class PodInput(NamespaceInput):
    pod_name: str = Field(min_length=1, max_length=253)


class PodLogsInput(PodInput):
    tail_lines: int = Field(default=100, ge=1, le=1000)


class DeploymentInput(NamespaceInput):
    deployment_name: str = Field(min_length=1, max_length=253)


class RecentEventsInput(BaseModel):
    limit: int = Field(default=100, ge=1, le=200)


class ClusterInfoOutput(BaseModel):
    name: str
    version: str | None
    node_count: int
    namespace_count: int


class NamespaceOutput(BaseModel):
    name: str
    status: str | None
    created_at: datetime | None


class NamespacesOutput(BaseModel):
    items: list[NamespaceOutput]


class NodeOutput(BaseModel):
    name: str
    ready: bool
    roles: list[str]
    kubelet_version: str | None
    os_image: str | None
    capacity_cpu: str | None
    capacity_memory: str | None


class NodesOutput(BaseModel):
    items: list[NodeOutput]


class ContainerStatusOutput(BaseModel):
    name: str
    ready: bool
    restart_count: int
    state: Literal["running", "waiting", "terminated", "unknown"]
    reason: str | None


class PodOutput(BaseModel):
    name: str
    namespace: str
    phase: str | None
    node_name: str | None
    start_time: datetime | None
    containers: list[ContainerStatusOutput]
    container_count: int
    reason: str | None


class PodsOutput(BaseModel):
    items: list[PodOutput]


class PodLogsOutput(BaseModel):
    namespace: str
    pod_name: str
    logs: str
    truncated: bool


class EventOutput(BaseModel):
    name: str
    namespace: str | None
    involved_kind: str | None
    involved_name: str | None
    type: str | None
    reason: str | None
    message: str
    count: int
    event_time: datetime | None


class EventsOutput(BaseModel):
    items: list[EventOutput]


class DeploymentOutput(BaseModel):
    name: str
    namespace: str
    replicas: int
    ready_replicas: int
    updated_replicas: int
    available_replicas: int
    unavailable_replicas: int


class DeploymentsOutput(BaseModel):
    items: list[DeploymentOutput]
