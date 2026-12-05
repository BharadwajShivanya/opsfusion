"""Troubleshooting agent endpoint (FR-3, section 3.3 'AI Troubleshooting Agent Loop')."""

import time

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.agents.troubleshooting import AgentFailure, TroubleshootingResult, agent
from app.core.exceptions import OpsFusionException
from app.db.session import get_db
from app.kubernetes.session import active_cluster
from app.kubernetes.tools import KubernetesToolError
from app.services.audit import record_audit
from app.services.investigations import (
    AGENT_ACTOR,
    RemediationProposal,
    evaluate_remediation,
    persist_investigation,
)

router = APIRouter()


class InvestigationRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


class InvestigationResponse(TroubleshootingResult):
    """Grounded RCA plus the records it produced and an optional proposal awaiting approval."""

    cluster_name: str
    elapsed_ms: int
    proposal: RemediationProposal | None = None
    # When there is no proposal: why not (e.g. CrashLoopBackOff, ImagePullBackOff).
    proposal_note: str | None = None
    failure_mode: str = "unknown"
    incident_id: str | None = None
    recommendation_id: str | None = None
    action_id: str | None = None


@router.post("/investigate", response_model=InvestigationResponse, summary="Investigate a Kubernetes issue")
async def investigate(payload: InvestigationRequest, db: AsyncSession = Depends(get_db)) -> InvestigationResponse:
    """Investigate against the active cluster through the fixed read-only tools."""
    started = time.perf_counter()
    cluster_id = active_cluster.cluster_id

    def run(tools, cluster_name):
        result = agent.investigate(payload.question, tools)
        return result, evaluate_remediation(result, tools), cluster_name

    try:
        result, decision, cluster_name = await run_in_threadpool(active_cluster.read, run)
    except (KubernetesToolError, AgentFailure) as exc:
        code = exc.code
        message = exc.message if isinstance(exc, AgentFailure) else str(exc)
        await record_audit(
            db, actor=AGENT_ACTOR, action="agent.investigate", resource="cluster",
            result="error", cluster_id=cluster_id, details=f"Investigation failed ({code}).",
            metadata={"question": payload.question[:500], "error_code": code},
        )
        raise OpsFusionException(message, code, exc.status_code) from None

    proposal = decision.proposal
    ids = await persist_investigation(
        db, cluster_id=cluster_id, question=payload.question, result=result, proposal=proposal, note=decision.note,
    )
    target = result.affected_resource
    await record_audit(
        db, actor=AGENT_ACTOR, action="agent.investigate",
        resource=f"{target.kind.lower()}/{target.namespace or '-'}/{target.name}" if target else "cluster",
        result="success", cluster_id=cluster_id,
        details=f"Read-only investigation finished: {len(result.trace)} tool calls, severity {result.severity}.",
        metadata={"question": payload.question[:500], "incident_id": ids.incident_id,
                  "proposed_action": proposal.action if proposal else None},
    )
    return InvestigationResponse(
        **result.model_dump(),
        cluster_name=cluster_name,
        elapsed_ms=int((time.perf_counter() - started) * 1000),
        proposal=proposal,
        proposal_note=decision.note,
        failure_mode=decision.failure_mode,
        incident_id=ids.incident_id,
        recommendation_id=ids.recommendation_id,
        action_id=ids.action_id,
    )
