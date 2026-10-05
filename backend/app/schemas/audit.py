"""Audit log schemas."""

import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class AuditLogBase(BaseModel):
    cluster_id: Optional[str] = None
    actor: str
    actor_type: str = Field("system", description="operator, agent, system")
    action: str
    resource: str
    result: str = Field("success", description="success, denied, error")
    details: Optional[str] = None
    extra_metadata: Optional[str] = None


class AuditLogCreate(AuditLogBase):
    pass


class AuditLogRead(AuditLogBase):
    id: str
    timestamp: datetime.datetime

    model_config = ConfigDict(from_attributes=True)
