"""API endpoints for the Cloud Security Agent."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.agents.cloud_security import cloud_security_agent
from app.db.session import get_db
from app.schemas.cloud_security import (
    CloudSecurityAnalyzeRequest,
    CloudSecurityAnalyzeResponse,
    CloudSecurityScanRequest,
    CloudSecurityScanResponse,
)
from app.services.audit import record_audit
from app.services.cloud_security import scan_cloud_security

router = APIRouter()


@router.post(
    "/scan",
    response_model=CloudSecurityScanResponse,
    summary="Run read-only Cloud Security posture scan",
)
async def run_security_scan(
    payload: CloudSecurityScanRequest | None = None,
    db: AsyncSession = Depends(get_db),
) -> CloudSecurityScanResponse:
    """Scan AWS account (and optional Kubernetes cluster) security posture without mutations."""
    req = payload or CloudSecurityScanRequest()
    try:
        result = await run_in_threadpool(scan_cloud_security, req)
    except RuntimeError as exc:
        await record_audit(
            db,
            actor="operator",
            actor_type="operator",
            action="security.scan",
            resource=f"aws:{req.region}",
            result="error",
            details=str(exc),
        )
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except Exception as exc:
        await record_audit(
            db,
            actor="operator",
            actor_type="operator",
            action="security.scan",
            resource=f"aws:{req.region}",
            result="error",
            details=f"Cloud security scan failed: {type(exc).__name__}",
        )
        raise HTTPException(status_code=400, detail=f"AWS Security Scan error: {exc}") from exc

    await record_audit(
        db,
        actor="operator",
        actor_type="operator",
        action="security.scan",
        resource=f"aws:{result.accountId}",
        result="success",
        details=(
            f"Read-only posture scan finished: score {result.postureScore}/100, "
            f"{result.failedChecks} failed, {result.warningChecks} warnings."
        ),
        metadata={
            "region": result.region,
            "posture_score": result.postureScore,
            "kubernetes_included": result.kubernetesIncluded,
        },
    )
    return result


@router.post(
    "/analyze",
    response_model=CloudSecurityAnalyzeResponse,
    summary="Ask the Cloud Security Agent about scan findings",
)
async def analyze_security_posture(
    payload: CloudSecurityAnalyzeRequest,
    db: AsyncSession = Depends(get_db),
) -> CloudSecurityAnalyzeResponse:
    """Answer an operator security question grounded in the supplied posture snapshot."""
    response = await run_in_threadpool(
        cloud_security_agent.analyze, payload.question, payload.scan
    )
    await record_audit(
        db,
        actor="opsfusion-security-agent",
        action="security.analyze",
        resource=f"aws:{payload.scan.accountId}",
        result="success",
        details=f"Security analysis completed ({response.mode}) citing {len(response.cited_finding_ids)} findings.",
        metadata={
            "question": payload.question[:500],
            "mode": response.mode,
            "cited_finding_ids": response.cited_finding_ids,
        },
    )
    return response
