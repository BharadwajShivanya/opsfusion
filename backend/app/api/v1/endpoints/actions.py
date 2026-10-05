"""Controlled Remediation Actions API endpoints."""

import json
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.models.action import Action
from app.schemas.action import ActionRead
from app.schemas.remediation import RemediationRequest, RemediationResponse
from app.models.audit import AuditLog
from app.core.exceptions import OpsFusionException
from app.kubernetes.session import active_cluster
from app.kubernetes.tools import KubernetesToolError
from app.kubernetes.remediation import RemediationError
from starlette.concurrency import run_in_threadpool

router = APIRouter()


@router.post("/remediate", response_model=RemediationResponse, summary="Run a human-approved Kubernetes remediation")
async def remediate(payload: RemediationRequest, db: AsyncSession = Depends(get_db)) -> RemediationResponse:
    """Persist approval audit first, check RBAC, mutate via fixed client method, then verify."""
    if not payload.confirmed:
        raise OpsFusionException("Explicit confirmation is required before modifying the cluster.", "CONFIRMATION_REQUIRED", 400)

    target_kind = "pod" if payload.action == "delete_pod" else "deployment"
    resource = f"{target_kind}/{payload.namespace}/{payload.resource_name}"
    audit = AuditLog(
        id=str(uuid.uuid4()), actor=payload.approved_by, actor_type="operator",
        action=f"remediation.{payload.action}", resource=resource, result="pending",
        details="Human approval recorded; permission check and verified execution pending.",
        extra_metadata=json.dumps({"approval": "explicit", "action": payload.action}),
    )
    db.add(audit)
    await db.commit()

    try:
        result = await run_in_threadpool(
            active_cluster.remediate,
            lambda service, _cluster: service.delete_pod(payload.namespace, payload.resource_name)
            if payload.action == "delete_pod"
            else service.restart_deployment(payload.namespace, payload.resource_name),
        )
    except (KubernetesToolError, RemediationError) as exc:
        audit.result = "denied" if exc.code in {"RBAC_PERMISSION_DENIED", "NO_CLUSTER_CONNECTED"} else "error"
        audit.details = f"Permission check or Kubernetes action failed ({exc.code}); no success reported."
        await db.commit()
        raise OpsFusionException(str(exc), exc.code, exc.status_code) from None

    verified = bool(result.get("verified")) and result.get("status") == "SUCCESS"
    # Success is recorded only when the service observed the expected post-action state.
    result["status"] = "SUCCESS" if verified else "FAILED"
    result["verified"] = verified
    audit.result = "success" if verified else "failed"
    audit.details = result.get("verification", "Post-action verification failed.")
    audit.extra_metadata = json.dumps({"approval": "explicit", "action": payload.action, "verified": verified})
    await db.commit()
    return RemediationResponse(
        **result, action=payload.action, approved_by=payload.approved_by,
    )


@router.get(
    "",
    response_model=List[ActionRead],
    summary="List Remediation Actions",
    description="Retrieve all proposed and executed remediation actions.",
)
@router.get("/", response_model=List[ActionRead], include_in_schema=False)
async def list_actions(
    status: Optional[str] = Query(None, description="Filter by status: pending_approval, approved, completed"),
    db: AsyncSession = Depends(get_db),
) -> List[ActionRead]:
    """Retrieve list of remediation actions."""
    try:
        stmt = select(Action)
        if status:
            stmt = stmt.where(Action.status == status)
        stmt = stmt.order_by(Action.created_at.desc())
        result = await db.execute(stmt)
        return list(result.scalars().all())
    except Exception:
        return []
