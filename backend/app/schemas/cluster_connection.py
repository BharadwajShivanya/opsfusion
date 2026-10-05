"""Request and safe response schemas for one-shot cluster connection."""

from pydantic import BaseModel, Field


class ClusterConnectRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    kubeconfig: str = Field(min_length=1, max_length=1_000_000, repr=False)


class ClusterConnectResponse(BaseModel):
    name: str
    status: str
    version: str | None
    node_count: int
    namespace_count: int
