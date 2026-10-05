"""Human-approved remediation request and verified result schemas."""

from typing import Literal

from pydantic import BaseModel, Field


class RemediationRequest(BaseModel):
    action: Literal["delete_pod", "restart_deployment"]
    namespace: str = Field(min_length=1, max_length=253, pattern=r"^[a-z0-9]([-a-z0-9]*[a-z0-9])?$")
    resource_name: str = Field(min_length=1, max_length=253, pattern=r"^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$")
    approved_by: str = Field(min_length=1, max_length=128)
    confirmed: bool


class RemediationResponse(BaseModel):
    status: Literal["SUCCESS", "FAILED"]
    verified: bool
    verification: str
    resource: str
    action: Literal["delete_pod", "restart_deployment"]
    approved_by: str
