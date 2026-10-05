"""Incident schemas."""

import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class IncidentBase(BaseModel):
    cluster_id: str
    severity: str = Field("warning", description="critical, warning, info")
    status: str = Field("open", description="open, investigating, resolved")
    issue: str
    resource_type: str = Field("pod", description="pod, deployment, node")
    resource_name: str
    namespace: str


class IncidentCreate(IncidentBase):
    pass


class IncidentRead(IncidentBase):
    id: str
    detected_at: datetime.datetime
    root_cause_analysis: Optional[str] = None
    recommended_action: Optional[str] = None
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)
