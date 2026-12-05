"""Request and safe response schemas for one-shot cluster connection."""

from pydantic import BaseModel, Field


class ClusterConnectRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    # Hard cap here; the endpoint enforces the exact 1 MB (FR-1.2) limit with a clear 413 error.
    kubeconfig: str = Field(min_length=1, max_length=2_000_000, repr=False)


class ClusterConnectResponse(BaseModel):
    id: str | None = None
    name: str
    status: str
    version: str | None
    node_count: int
    namespace_count: int
