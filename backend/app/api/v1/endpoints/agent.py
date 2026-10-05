"""Troubleshooting agent endpoint."""

from fastapi import APIRouter
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.agents.troubleshooting import AgentFailure, TroubleshootingResult, agent
from app.core.exceptions import OpsFusionException
from app.kubernetes.session import active_cluster
from app.kubernetes.tools import KubernetesToolError

router = APIRouter()


class InvestigationRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


@router.post("/investigate", response_model=TroubleshootingResult, summary="Investigate a Kubernetes issue")
async def investigate(payload: InvestigationRequest) -> TroubleshootingResult:
    """Investigate against the active cluster through the fixed read-only tools."""
    try:
        return await run_in_threadpool(
            active_cluster.read,
            lambda tools, _cluster_name: agent.investigate(payload.question, tools),
        )
    except KubernetesToolError as exc:
        raise OpsFusionException(str(exc), exc.code, exc.status_code) from None
    except AgentFailure as exc:
        raise OpsFusionException(exc.message, exc.code, exc.status_code) from None
