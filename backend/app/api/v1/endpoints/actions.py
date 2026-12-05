"""Supervised Human-in-the-Loop remediation (FR-4) and action history.

Flow (SRS section 3.3, 'Supervised Human Remediation Flow'):
  1. reject unless confirmed=true                        -> 400 CONFIRMATION_REQUIRED
  2. write an immutable 'pending' audit row FIRST        -> 503 if the DB is down
  3. SelfSubjectAccessReview (inside the service)        -> 403 RBAC_PERMISSION_DENIED
  4. execute the fixed mutation, then poll 2s / 60s
  5. write the final audit row (success/failed/denied/error) and update the Action
"""

import datetime
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.exceptions import OpsFusionException
from app.core.logging import logger
from app.db.session import get_db
from app.kubernetes.remediation import RemediationError
from app.kubernetes.session import active_cluster
from app.kubernetes.tools import KubernetesToolError
from app.models.action import Action
from app.models.incident import Incident
from app.models.recommendation import Recommendation
from app.schemas.action import ActionRead
from app.schemas.remediation import RemediationRequest, RemediationResponse
from app.services.audit import record_audit

router = APIRouter()


def _now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


async def _load_pending_action(db: AsyncSession, payload: RemediationRequest) -> Action | None:
    if not payload.action_id:
        return None
    action = await db.get(Action, payload.action_id)
    if action is None:
        raise OpsFusionException("The proposed action was not found.", "ACTION_NOT_FOUND", 404)
    if action.status != "pending_approval":
        raise OpsFusionException(f"The action is already '{action.status}'.", "ACTION_NOT_PENDING", 409)
    expected_target = f"{'pod' if payload.action == 'delete_pod' else 'deployment'}/{payload.resource_name}"
    if (action.action_type, action.namespace, action.target_resource) != (payload.action, payload.namespace, expected_target):
        raise OpsFusionException("The request does not match the proposed action.", "ACTION_MISMATCH", 400)
    return action


async def _safe_commit(db: AsyncSession) -> None:
    try:
        await db.commit()
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning(f"Could not update action history: {type(exc).__name__}")


@router.post("/remediate", response_model=RemediationResponse, summary="Run a human-approved Kubernetes remediation")
async def remediate(payload: RemediationRequest, db: AsyncSession = Depends(get_db)) -> RemediationResponse:
    target_kind = "pod" if payload.action == "delete_pod" else "deployment"
    resource = f"{target_kind}/{payload.namespace}/{payload.resource_name}"
    cluster_id = active_cluster.cluster_id
    correlation_id = str(uuid.uuid4())
    base_meta = {"correlation_id": correlation_id, "action": payload.action, "action_id": payload.action_id}

    # FR-4.1 human confirmation gate.
    if not payload.confirmed:
        await record_audit(
            db, actor=payload.approved_by, actor_type="operator", action=f"remediation.{payload.action}",
            resource=resource, result="denied", cluster_id=cluster_id,
            details="Rejected: explicit confirmation missing (CONFIRMATION_REQUIRED).", metadata=base_meta,
        )
        raise OpsFusionException("Explicit confirmation is required before modifying the cluster.", "CONFIRMATION_REQUIRED", 400)

    action = await _load_pending_action(db, payload)

    # Step 3: the approval is on record before any cluster call; refuse to act otherwise.
    try:
        await record_audit(
            db, actor=payload.approved_by, actor_type="operator", action=f"remediation.{payload.action}",
            resource=resource, result="pending", cluster_id=cluster_id,
            details="Human approval recorded; permission check and verified execution pending.",
            metadata={**base_meta, "approval": "explicit"}, required=True,
        )
    except SQLAlchemyError:
        raise OpsFusionException("The audit trail is unavailable, so no action was taken.", "AUDIT_UNAVAILABLE", 503) from None

    if action is None and cluster_id is not None:
        action = Action(
            id=str(uuid.uuid4()), cluster_id=cluster_id, incident_id=None,
            title=f"{payload.action} {target_kind}/{payload.resource_name}", action_type=payload.action,
            target_resource=f"{target_kind}/{payload.resource_name}", namespace=payload.namespace,
            requested_by=payload.approved_by,
        )
        db.add(action)
    if action is not None:
        action.status = "executing"
        action.approved_by = payload.approved_by
        action.approved_at = _now()
        await _safe_commit(db)

    try:
        result = await run_in_threadpool(
            active_cluster.remediate,
            lambda service, _cluster: service.delete_pod(payload.namespace, payload.resource_name)
            if payload.action == "delete_pod"
            else service.restart_deployment(payload.namespace, payload.resource_name),
        )
    except (KubernetesToolError, RemediationError) as exc:
        outcome = "denied" if exc.code in {"RBAC_PERMISSION_DENIED", "NO_CLUSTER_CONNECTED"} else "error"
        await record_audit(
            db, actor=payload.approved_by, actor_type="operator", action=f"remediation.{payload.action}",
            resource=resource, result=outcome, cluster_id=cluster_id,
            details=f"Permission check or Kubernetes action failed ({exc.code}); no success reported.",
            metadata={**base_meta, "error_code": exc.code},
        )
        if action is not None:
            action.status = outcome
            action.verification_status = "not_run"
            action.details = f"{exc.code}: {exc}"
            await _safe_commit(db)
        raise OpsFusionException(str(exc), exc.code, exc.status_code) from None

    # Success is reported only when the watcher observed the expected post-action state.
    verified = bool(result.get("verified")) and result.get("status") == "SUCCESS"
    result["status"] = "SUCCESS" if verified else "FAILED"
    result["verified"] = verified
    await record_audit(
        db, actor=payload.approved_by, actor_type="operator", action=f"remediation.{payload.action}",
        resource=resource, result="success" if verified else "failed", cluster_id=cluster_id,
        details=result.get("verification", "Post-action verification failed."),
        metadata={**base_meta, "verified": verified},
    )
    if action is not None:
        action.status = "completed" if verified else "failed"
        action.verification_status = "verified_healthy" if verified else "verification_failed"
        action.details = result.get("verification")
        if action.incident_id:
            incident = await db.get(Incident, action.incident_id)
            if incident is not None and verified:
                incident.status = "resolved"
            recs = (await db.execute(
                select(Recommendation).where(Recommendation.incident_id == action.incident_id)
            )).scalars().all()
            for rec in recs:
                rec.status = "approved"
        await _safe_commit(db)

    return RemediationResponse(
        **result, action=payload.action, approved_by=payload.approved_by,
        action_id=action.id if action is not None else None, audit_correlation_id=correlation_id,
    )


@router.post("/{action_id}/dismiss", response_model=ActionRead, summary="Dismiss a proposed action")
async def dismiss_action(action_id: str, dismissed_by: str = Query(..., min_length=1, max_length=128),
                         db: AsyncSession = Depends(get_db)) -> ActionRead:
    action = await db.get(Action, action_id)
    if action is None:
        raise OpsFusionException("The proposed action was not found.", "ACTION_NOT_FOUND", 404)
    if action.status != "pending_approval":
        raise OpsFusionException(f"The action is already '{action.status}'.", "ACTION_NOT_PENDING", 409)
    action.status = "dismissed"
    action.details = f"Dismissed by {dismissed_by}."
    await db.commit()
    await record_audit(
        db, actor=dismissed_by, actor_type="operator", action=f"remediation.{action.action_type}.dismiss",
        resource=f"{action.target_resource}", result="success", cluster_id=action.cluster_id,
        details="Operator dismissed the proposed remediation.", metadata={"action_id": action.id},
    )
    return action


@router.get(
    "",
    response_model=List[ActionRead],
    summary="List Remediation Actions",
    description="Retrieve all proposed and executed remediation actions.",
)
@router.get("/", response_model=List[ActionRead], include_in_schema=False)
async def list_actions(
    status: Optional[str] = Query(None, description="pending_approval, executing, completed, failed, denied, error, dismissed"),
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> List[ActionRead]:
    try:
        stmt = select(Action)
        if status:
            stmt = stmt.where(Action.status == status)
        stmt = stmt.order_by(Action.created_at.desc()).limit(limit)
        result = await db.execute(stmt)
        return list(result.scalars().all())
    except SQLAlchemyError:
        return []
