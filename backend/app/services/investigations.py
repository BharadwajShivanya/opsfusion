"""Turn a grounded RCA into incident records and a *proposed* remediation.

Important safety property: the LLM never proposes a mutation. It only names
the affected resource. This module derives the remediation deterministically
from that resource and from live, read-only cluster data:

* Deployment          -> restart_deployment (rolling restart)
* Pod with controller -> delete_pod (the controller recreates it)
* Bare pod / anything else / UNKNOWN root cause -> no proposal

and ONLY when a restart can plausibly help: the pods are Running but failing
readiness (hung process, stale connection...). Image/config errors,
CrashLoopBackOff and Pending pods get an explanation instead of a proposal,
because restarting them would just reproduce the failure.

The proposal is stored as an Action with status ``pending_approval``; nothing
runs until an operator approves it through POST /api/v1/actions/remediate.
"""

from __future__ import annotations

import json
import re
import uuid
from typing import Literal

from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.troubleshooting import TroubleshootingResult
from app.core.logging import logger
from app.kubernetes.tools import KubernetesReadOnlyTools, KubernetesToolError
from app.models.action import Action
from app.models.incident import Incident
from app.models.recommendation import Recommendation
from app.schemas.kubernetes_tools import PodOutput

_DNS_NAME = re.compile(r"^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$")
_DNS_LABEL = re.compile(r"^[a-z0-9]([-a-z0-9]*[a-z0-9])?$")

AGENT_ACTOR = "opsfusion-agent"


class RemediationProposal(BaseModel):
    action: Literal["delete_pod", "restart_deployment"]
    namespace: str
    resource_name: str
    target_resource: str
    reason: str
    risk_level: Literal["low", "medium", "high"]
    # What the operator should expect after approving (shown in the gate).
    expected_outcome: str = ""


FailureMode = Literal[
    "unready_running",   # pods run but fail readiness: hung / degraded / stale connection
    "crash_loop",        # kubelet is already restarting the container and it keeps crashing
    "image_or_config",   # bad image, missing secret/configmap, invalid spec
    "pending",           # not scheduled / waiting for resources
    "healthy",           # nothing wrong right now
    "unknown",
]


class RemediationDecision(BaseModel):
    """Why OpsFusion did or did not propose a fix. Shown to the operator."""

    proposal: RemediationProposal | None = None
    failure_mode: FailureMode = "unknown"
    note: str | None = None


class InvestigationRecordIds(BaseModel):
    incident_id: str | None = None
    recommendation_id: str | None = None
    action_id: str | None = None


# Waiting reasons that only a change to the spec (image, env, secret...) can fix.
_SPEC_PROBLEMS = {
    "ImagePullBackOff", "ErrImagePull", "InvalidImageName",
    "CreateContainerConfigError", "CreateContainerError",
}


def classify_pods(pods: list[PodOutput]) -> tuple[FailureMode, str | None]:
    """Decide whether restarting could plausibly fix these pods.

    A restart (rolling restart or deleting a pod) only helps when the failure
    is in the *running process state* - e.g. an app that lost its database
    connection and never reconnects, a hung worker, a leaked resource.
    It cannot help when the spec itself is wrong, and it adds nothing when
    Kubernetes is already restarting a crashing container over and over.
    """
    if not pods:
        return "unknown", None
    reasons = [c.reason for pod in pods for c in pod.containers if c.state == "waiting" and c.reason]
    spec = sorted({reason for reason in reasons if reason in _SPEC_PROBLEMS})
    if spec:
        return "image_or_config", spec[0]
    if "CrashLoopBackOff" in reasons:
        oom = any(c.last_terminated_reason == "OOMKilled" for pod in pods for c in pod.containers)
        return "crash_loop", "OOMKilled" if oom else "CrashLoopBackOff"
    if any(pod.phase == "Running" and any(not c.ready for c in pod.containers) for pod in pods):
        return "unready_running", None
    stuck = next((pod.phase for pod in pods if pod.phase in {"Pending", "Unknown"}), None)
    if stuck:
        return "pending", stuck
    return "healthy", None


_NOTES: dict[str, str] = {
    "image_or_config": (
        "The pods fail with {detail}. That needs a change to the deployment spec (image tag, "
        "secret, configmap or env), which OpsFusion does not make (SRS 2.7). A restart or pod "
        "deletion would recreate the same broken pod, so no remediation is proposed."
    ),
    "crash_loop": (
        "The container is in CrashLoopBackOff: Kubernetes is already restarting it and it keeps "
        "crashing, so another restart would not help. Fix the cause shown in the logs (often missing "
        "configuration); no remediation is proposed."
    ),
    "crash_loop_oom": (
        "The container is being OOMKilled: it uses more memory than its limit, and Kubernetes keeps "
        "restarting it into the same limit. A restart cannot fix that; raise resources.limits.memory "
        "or fix the memory use. No remediation is proposed."
    ),
    "pending": (
        "Pods are {detail}: they are not scheduled or are waiting for resources. Restarting "
        "cannot fix scheduling, so no remediation is proposed."
    ),
    "healthy": "No failure was found: the affected workloads look healthy right now, so no remediation is needed.",
}


def _pods_of_deployment(tools: KubernetesReadOnlyTools, namespace: str, name: str) -> list[PodOutput]:
    """Pods whose controlling ReplicaSet belongs to the deployment (<name>-<hash>)."""
    prefix = f"{name}-"
    return [
        pod for pod in tools.list_pods(namespace).items
        if pod.owner_kind == "ReplicaSet" and (pod.owner_name or "").startswith(prefix)
        and (pod.owner_name or "")[len(prefix):].isalnum()
    ]


def evaluate_remediation(result: TroubleshootingResult, tools: KubernetesReadOnlyTools) -> RemediationDecision:
    resource = result.affected_resource
    if result.severity == "info":
        return RemediationDecision(failure_mode="healthy", note=_NOTES["healthy"])
    if result.root_cause.classification != "INFERENCE":
        return RemediationDecision(note="The root cause is not established, so no remediation is proposed.")
    if resource is None:
        return RemediationDecision(note=(
            "This answer covers several workloads, so no single fix is proposed. Ask about one "
            "workload (for example: why is payments-api not ready in namespace opsfusion-demo?) "
            "to get a remediation proposal for it."
        ))
    if result.severity in {"info", "unknown"}:
        return RemediationDecision(failure_mode="healthy", note=_NOTES["healthy"])
    namespace = resource.namespace or ""
    if not _DNS_LABEL.match(namespace) or not _DNS_NAME.match(resource.name):
        return RemediationDecision(note="The affected resource name is not a valid Kubernetes name.")
    if resource.kind not in {"Deployment", "Pod"}:
        return RemediationDecision(note=f"OpsFusion only remediates Deployments and Pods, not {resource.kind}s.")

    try:
        if resource.kind == "Deployment":
            tools.get_deployment(namespace, resource.name)  # must exist
            pods = _pods_of_deployment(tools, namespace, resource.name)
        else:
            pod = tools.get_pod(namespace, resource.name)
            if not pod.owner_kind:
                return RemediationDecision(note=(
                    "This is a bare pod with no controller. Deleting it would not bring it back, "
                    "so no remediation is proposed."
                ))
            pods = [pod]
    except KubernetesToolError as exc:
        if exc.code == "RESOURCE_NOT_FOUND":
            return RemediationDecision(note=(
                f"{resource.kind} '{resource.name}' does not exist in namespace '{namespace}', so there is "
                "nothing to remediate. Check the name and namespace in your question."
            ))
        return RemediationDecision(note=f"Could not re-check the resource ({exc.code}), so no remediation is proposed.")

    mode, detail = classify_pods(pods)
    if mode != "unready_running":
        key = "crash_loop_oom" if mode == "crash_loop" and detail == "OOMKilled" else mode
        note = _NOTES.get(key, "The pod state does not show a failure that a restart can fix.")
        return RemediationDecision(failure_mode=mode, note=note.format(detail=detail or mode))

    if resource.kind == "Deployment":
        proposal = RemediationProposal(
            action="restart_deployment",
            namespace=namespace,
            resource_name=resource.name,
            target_resource=f"deployment/{resource.name}",
            reason="Pods are running but failing readiness. A rolling restart starts fresh processes "
                   "with clean state (e.g. new database connections) while old pods keep serving.",
            risk_level="medium",
            expected_outcome="SUCCESS if the new pods pass readiness within 60s. If the underlying "
                             "dependency is still down, they stay unready and the result is FAILED.",
        )
    else:
        proposal = RemediationProposal(
            action="delete_pod",
            namespace=namespace,
            resource_name=resource.name,
            target_resource=f"pod/{resource.name}",
            reason=f"The pod is running but not ready, and it is managed by {pods[0].owner_kind}/"
                   f"{pods[0].owner_name}, which will create a fresh replacement.",
            risk_level="low",
            expected_outcome="SUCCESS when the original pod (by UID) is gone; the controller schedules a new one.",
        )
    return RemediationDecision(proposal=proposal, failure_mode=mode)


def derive_proposal(result: TroubleshootingResult, tools: KubernetesReadOnlyTools) -> RemediationProposal | None:
    """Backwards-compatible helper: the proposal only."""
    return evaluate_remediation(result, tools).proposal


def _risk_from_severity(severity: str) -> str:
    return {"critical": "high", "high": "high", "medium": "medium"}.get(severity, "low")


async def persist_investigation(
    db: AsyncSession,
    *,
    cluster_id: str | None,
    question: str,
    result: TroubleshootingResult,
    proposal: RemediationProposal | None,
    note: str | None = None,
) -> InvestigationRecordIds:
    """FR-5.2: store the incident, its RCA and recommendation, and any proposed action."""
    if cluster_id is None:
        return InvestigationRecordIds()
    resource = result.affected_resource
    namespace = (resource.namespace if resource and resource.namespace else "cluster-wide")[:64]
    resource_type = resource.kind.lower() if resource else "cluster"
    resource_name = resource.name if resource else "-"
    rca = {
        "summary": result.root_cause.summary,
        "classification": result.root_cause.classification,
        "confidence": result.confidence,
        "facts": [fact.model_dump(mode="json") for fact in result.evidence.facts],
        "inferences": result.evidence.inferences,
    }
    try:
        incident = Incident(
            id=str(uuid.uuid4()),
            cluster_id=cluster_id,
            severity=result.severity,
            status="open",
            issue=question[:256],
            resource_type=resource_type[:32],
            resource_name=resource_name[:256],
            namespace=namespace,
            root_cause_analysis=json.dumps(rca, default=str),
            recommended_action=proposal.action if proposal else (note or result.suggested_action),
        )
        recommendation = Recommendation(
            id=str(uuid.uuid4()),
            incident_id=incident.id,
            cluster_id=cluster_id,
            issue=question[:256],
            root_cause=result.root_cause.summary,
            recommendation=result.recommendation,
            confidence=result.confidence,
            risk_level=proposal.risk_level if proposal else _risk_from_severity(result.severity),
            status="pending" if proposal else "informational",
            target_resource=(proposal.target_resource if proposal else f"{resource_type}/{resource_name}")[:256],
            namespace=namespace,
            action_type=proposal.action if proposal else "none",
        )
        db.add_all([incident, recommendation])
        action_id = None
        if proposal is not None:
            action = Action(
                id=str(uuid.uuid4()),
                cluster_id=cluster_id,
                incident_id=incident.id,
                title=f"{proposal.action} {proposal.target_resource}",
                action_type=proposal.action,
                target_resource=proposal.target_resource,
                namespace=proposal.namespace,
                requested_by=AGENT_ACTOR,
                status="pending_approval",
                verification_status="pending",
                details=proposal.reason,
            )
            db.add(action)
            action_id = action.id
        await db.commit()
        return InvestigationRecordIds(incident_id=incident.id, recommendation_id=recommendation.id, action_id=action_id)
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning(f"Could not persist investigation: {type(exc).__name__}")
        return InvestigationRecordIds()
