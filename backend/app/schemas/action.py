"""Remediation Action schemas."""

import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class ActionBase(BaseModel):
    cluster_id: str
    incident_id: Optional[str] = None
    title: str
    action_type: str = Field(..., description="restart_deployment, delete_pod, scale_deployment")
    target_resource: str
    namespace: str
    requested_by: str
    details: Optional[str] = None
    dry_run_diff: Optional[str] = None


class ActionCreate(ActionBase):
    pass


class ActionApproval(BaseModel):
    approved_by: str = Field(..., description="Operator identity granting remediation execution")


class ActionRead(ActionBase):
    id: str
    approved_by: Optional[str] = None
    approved_at: Optional[datetime.datetime] = None
    status: str
    verification_status: str
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)
