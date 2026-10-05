"""Cluster request and response schemas."""

import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class ClusterBase(BaseModel):
    name: str = Field(..., max_length=128)
    provider: str = Field("kind", max_length=32)
    endpoint: Optional[str] = Field(None, max_length=256)
    auth_type: str = Field("kubeconfig", max_length=32)


class ClusterCreate(ClusterBase):
    raw_kubeconfig: Optional[str] = Field(None, description="Plaintext kubeconfig YAML to be encrypted")


class ClusterRead(ClusterBase):
    id: str
    version: Optional[str] = None
    status: str
    node_count: int
    pod_count: int
    is_active: bool
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)
