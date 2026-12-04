"""Human-approved remediation request and verified result schemas (FR-4)."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator


class RemediationRequest(BaseModel):
    action: Literal["delete_pod", "restart_deployment"]
    namespace: str = Field(min_length=1, max_length=63, pattern=r"^[a-z0-9]([-a-z0-9]*[a-z0-9])?$")
    resource_name: str = Field(min_length=1, max_length=253, pattern=r"^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$")
    # Operator signature (FR-4.1). Replace with the authenticated user once login exists.
    approved_by: str = Field(min_length=1, max_length=128)
    confirmed: bool = False
    # Optional: the pending Action proposed by an investigation. When given, the
    # request must match it exactly and the Action row is updated with the outcome.
    action_id: str | None = Field(default=None, max_length=64)

    @field_validator("approved_by")
    @classmethod
    def _strip_signature(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("approved_by must not be blank")
        return value


class RemediationResponse(BaseModel):
    status: Literal["SUCCESS", "FAILED"]
    verified: bool
    verification: str
    resource: str
    action: Literal["delete_pod", "restart_deployment"]
    approved_by: str
    action_id: str | None = None
    audit_correlation_id: str | None = None
    desired_replicas: int | None = None
    ready_replicas: int | None = None
