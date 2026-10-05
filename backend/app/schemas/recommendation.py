"""Recommendation schemas."""

import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class RecommendationBase(BaseModel):
    cluster_id: str
    incident_id: Optional[str] = None
    issue: str
    root_cause: str
    recommendation: str
    confidence: float = Field(0.85, ge=0.0, le=1.0)
    risk_level: str = Field("low", description="low, medium, high")
    status: str = Field("pending", description="pending, approved, dismissed")
    target_resource: str
    namespace: str
    action_type: str = Field("restart_deployment")


class RecommendationCreate(RecommendationBase):
    pass


class RecommendationRead(RecommendationBase):
    id: str
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)
