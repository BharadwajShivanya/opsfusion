"""End-to-end API tests for the SRS section 7 acceptance matrix.

FR-1.1 / FR-1.3  kubeconfig parsing and security rules
FR-2.1           structured 409 when no cluster is connected
FR-4.1 / FR-4.2  confirmation gate and RBAC denial
FR-4.4 / FR-5.1  verified result + append-only audit trail
FR-5.2           investigation -> incident, recommendation, pending action -> approval
"""

import base64
import json
import uuid
from types import SimpleNamespace as Obj
from unittest.mock import Mock

import pytest
from sqlalchemy import select

from app.agents.troubleshooting import TroubleshootingResult
from app.kubernetes import session as session_module
from app.kubernetes.connection import cluster_name_from_kubeconfig, create_api_client_from_kubeconfig, ClusterConnectionError
from app.kubernetes.remediation import RemediationError
from app.kubernetes.tools import KubernetesToolError
from app.models.action import Action
from app.models.audit import AuditLog, AuditLogImmutableError
from app.models.cluster import Cluster
from app.models.incident import Incident
from app.models.recommendation import Recommendation
from app.schemas.cluster_connection import ClusterConnectResponse
from app.schemas.kubernetes_tools import ContainerStatusOutput, DeploymentOutput, PodOutput, PodsOutput
from app.services.investigations import derive_proposal, evaluate_remediation

B64 = base64.b64encode(b"-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n").decode()


def kubeconfig(user=None, cluster=None):
    return json.dumps({
        "apiVersion": "v1", "kind": "Config", "current-context": "kind-demo",
        "clusters": [{"name": "kind-demo", "cluster": {"server": "https://127.0.0.1:6443",
                                                         "certificate-authority-data": B64, **(cluster or {})}}],
        "contexts": [{"name": "kind-demo", "context": {"cluster": "kind-demo", "user": "admin"}}],
        "users": [{"name": "admin", "user": user or {"client-certificate-data": B64, "client-key-data": B64}}],
    })


# --------------------------------------------------------------------------- FR-1
def test_valid_kubeconfig_parses_in_memory_and_extracts_cluster_name():
    client = create_api_client_from_kubeconfig(kubeconfig())
    try:
        assert client.configuration.host == "https://127.0.0.1:6443"
    finally:
        client.close()
    assert cluster_name_from_kubeconfig(kubeconfig()) == "kind-demo"


@pytest.mark.parametrize("user,cluster,code", [
    ({"exec": {"command": "aws"}}, None, "UNSUPPORTED_KUBECONFIG_AUTH"),
    ({"auth-provider": {"name": "gcp"}}, None, "UNSUPPORTED_KUBECONFIG_AUTH"),
    ({"client-certificate": "/etc/cert", "client-key": "/etc/key"}, None, "UNSUPPORTED_KUBECONFIG_AUTH"),
    ({"tokenFile": "/var/run/token"}, None, "UNSUPPORTED_KUBECONFIG_AUTH"),
    (None, {"insecure-skip-tls-verify": True}, "INSECURE_TLS_CONFIGURATION"),
    (None, {"certificate-authority": "/etc/ca.crt"}, "UNSUPPORTED_KUBECONFIG_REFERENCE"),
])
def test_kubeconfig_security_rules(user, cluster, code):
    with pytest.raises(ClusterConnectionError) as error:
        create_api_client_from_kubeconfig(kubeconfig(user, cluster))
    assert error.value.code == code


async def test_connect_endpoint_blocks_exec_plugin_and_audits_without_secrets(async_client, db_session):
    secret = kubeconfig({"exec": {"command": "steal-credentials"}})
    response = await async_client.post("/api/v1/clusters/connect", json={"kubeconfig": secret})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "UNSUPPORTED_KUBECONFIG_AUTH"
    assert "steal-credentials" not in response.text
    rows = (await db_session.execute(select(AuditLog))).scalars().all()
    assert [(row.action, row.result) for row in rows] == [("cluster.connect", "error")]
    assert "steal-credentials" not in (rows[0].details or "") + (rows[0].extra_metadata or "")


async def test_connect_endpoint_rejects_kubeconfig_over_1mb(async_client):
    response = await async_client.post("/api/v1/clusters/connect", json={"kubeconfig": "a" * 1_000_001})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "KUBECONFIG_TOO_LARGE"


async def test_cluster_endpoints_return_409_without_session(async_client, monkeypatch):
    monkeypatch.setattr(session_module.active_cluster, "_handle", None)
    for path in ("/api/v1/clusters/current", "/api/v1/clusters/overview", "/api/v1/clusters/workloads"):
        response = await async_client.get(path)
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "NO_CLUSTER_CONNECTED"


# --------------------------------------------------------------------------- fixtures for FR-4 / FR-5
@pytest.fixture
async def connected(db_session, monkeypatch):
    """A fake connected cluster with a real Cluster row."""
    cluster = Cluster(id=str(uuid.uuid4()), name="kind-demo", provider="kubernetes")
    db_session.add(cluster)
    await db_session.commit()

    tools, remediation = Mock(), Mock()
    handle = session_module._ClusterHandle(
        tools, remediation,
        ClusterConnectResponse(id=cluster.id, name="kind-demo", status="connected", version="v1.31", node_count=1, namespace_count=3),
    )
    handle.cluster_id = cluster.id
    monkeypatch.setattr(session_module.active_cluster, "_handle", handle)
    return Obj(cluster=cluster, tools=tools, remediation=remediation)


async def audit_rows(db_session):
    return (await db_session.execute(select(AuditLog).order_by(AuditLog.timestamp))).scalars().all()


def remediation_body(**overrides):
    body = {"action": "restart_deployment", "namespace": "prod", "resource_name": "payments-api",
            "approved_by": "saksham", "confirmed": True}
    body.update(overrides)
    return body


# --------------------------------------------------------------------------- FR-4.1
async def test_remediation_requires_confirmation(async_client, db_session, connected):
    response = await async_client.post("/api/v1/actions/remediate", json=remediation_body(confirmed=False))
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "CONFIRMATION_REQUIRED"
    connected.remediation.restart_deployment.assert_not_called()
    assert [row.result for row in await audit_rows(db_session)] == ["denied"]


# --------------------------------------------------------------------------- FR-4.2
async def test_rbac_denial_returns_403_and_is_audited(async_client, db_session, connected):
    connected.remediation.restart_deployment.side_effect = RemediationError(
        "RBAC_PERMISSION_DENIED", "The connected Kubernetes identity is not allowed to perform this action.", 403)
    response = await async_client.post("/api/v1/actions/remediate", json=remediation_body())
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "RBAC_PERMISSION_DENIED"
    rows = await audit_rows(db_session)
    assert [row.result for row in rows] == ["pending", "denied"]
    assert rows[0].cluster_id == connected.cluster.id
    action = (await db_session.execute(select(Action))).scalar_one()
    assert action.status == "denied"


# --------------------------------------------------------------------------- FR-4.4 / FR-5.1
async def test_verified_remediation_writes_append_only_audit_trail(async_client, db_session, connected):
    connected.remediation.restart_deployment.return_value = {
        "status": "SUCCESS", "verified": True, "verification": "all replicas ready",
        "resource": "deployment/prod/payments-api", "desired_replicas": 2, "ready_replicas": 2,
    }
    response = await async_client.post("/api/v1/actions/remediate", json=remediation_body())
    assert response.status_code == 200
    body = response.json()
    assert body["verified"] is True and body["status"] == "SUCCESS"
    rows = await audit_rows(db_session)
    assert [row.result for row in rows] == ["pending", "success"]
    correlation = {json.loads(row.extra_metadata)["correlation_id"] for row in rows}
    assert correlation == {body["audit_correlation_id"]}
    history = (await async_client.get("/api/v1/actions")).json()
    assert history[0]["status"] == "completed" and history[0]["approved_by"] == "saksham"


async def test_unverified_remediation_reports_failed(async_client, db_session, connected):
    connected.remediation.delete_pod.return_value = {
        "status": "FAILED", "verified": False, "verification": "timeout", "resource": "pod/prod/x"}
    response = await async_client.post("/api/v1/actions/remediate",
                                       json=remediation_body(action="delete_pod", resource_name="x"))
    assert response.status_code == 200
    assert response.json() == response.json() | {"verified": False, "status": "FAILED"}
    assert [row.result for row in await audit_rows(db_session)] == ["pending", "failed"]


async def test_audit_rows_cannot_be_updated(db_session):
    entry = AuditLog(id="a1", actor="x", action="y", resource="z", result="pending")
    db_session.add(entry)
    await db_session.commit()
    entry.result = "success"
    with pytest.raises(AuditLogImmutableError):
        await db_session.commit()


# --------------------------------------------------------------------------- proposals
def rca(kind, name, severity="high", classification="INFERENCE"):
    return TroubleshootingResult.model_validate({
        "severity": severity,
        "root_cause": {"classification": classification, "summary": "s"},
        "evidence": {"facts": [], "inferences": []},
        "recommendation": "r", "confidence": 0.8, "suggested_action": "inspect logs",
        "affected_resource": {"kind": kind, "namespace": "prod", "name": name},
    })


def pod(owner_kind=None, owner_name=None, phase="Running", ready=True, waiting=None, name="p"):
    containers = [ContainerStatusOutput(
        name="app", ready=ready, restart_count=5 if waiting == "CrashLoopBackOff" else 0,
        state="waiting" if waiting else "running", reason=waiting,
    )]
    return PodOutput(name=name, namespace="prod", phase=phase, node_name=None, start_time=None,
                     containers=containers, container_count=1, reason=None, owner_kind=owner_kind,
                     owner_name=owner_name or ("rs-1" if owner_kind else None))


def deployment_tools(*pods):
    tools = Mock()
    tools.get_deployment.return_value = DeploymentOutput(name="payments-api", namespace="prod", replicas=2,
        ready_replicas=0, updated_replicas=2, available_replicas=0, unavailable_replicas=2)
    tools.list_pods.return_value = PodsOutput(items=list(pods))
    return tools


def owned(**kwargs):
    return pod(owner_kind="ReplicaSet", owner_name="payments-api-7d9f8c", **kwargs)


def test_restart_is_proposed_only_for_running_but_unready_pods():
    """The case a restart can fix: process alive, readiness failing (stale DB connection)."""
    decision = evaluate_remediation(rca("Deployment", "payments-api"), deployment_tools(owned(ready=False)))
    assert decision.proposal.action == "restart_deployment"
    assert decision.failure_mode == "unready_running"
    assert "SUCCESS" in decision.proposal.expected_outcome


@pytest.mark.parametrize("pods,mode,words", [
    ([owned(phase="Pending", ready=False, waiting="ImagePullBackOff")], "image_or_config", "ImagePullBackOff"),
    ([owned(phase="Pending", ready=False, waiting="CreateContainerConfigError")], "image_or_config", "spec"),
    ([owned(ready=False, waiting="CrashLoopBackOff")], "crash_loop", "already restarting"),
    ([owned(phase="Pending", ready=False)], "pending", "scheduled"),
    ([owned()], "healthy", "healthy"),
])
def test_no_restart_when_it_cannot_help(pods, mode, words):
    """Restarting a bad image, a crash loop or an unschedulable pod would just reproduce the failure."""
    decision = evaluate_remediation(rca("Deployment", "payments-api"), deployment_tools(*pods))
    assert decision.proposal is None
    assert decision.failure_mode == mode
    assert words in decision.note


def test_only_the_deployments_own_pods_are_considered():
    other = pod(owner_kind="ReplicaSet", owner_name="payments-api-db-5d4", waiting="CrashLoopBackOff", ready=False)
    decision = evaluate_remediation(rca("Deployment", "payments-api"), deployment_tools(owned(ready=False), other))
    assert decision.proposal is not None


def test_pod_rules():
    tools = Mock()
    tools.get_pod.return_value = pod("ReplicaSet", ready=False)
    assert derive_proposal(rca("Pod", "p"), tools).action == "delete_pod"
    tools.get_pod.return_value = pod(None, ready=False)  # bare pod would never come back
    decision = evaluate_remediation(rca("Pod", "p"), tools)
    assert decision.proposal is None and "bare pod" in decision.note
    tools.get_pod.return_value = pod("ReplicaSet", ready=False, waiting="CrashLoopBackOff")
    assert derive_proposal(rca("Pod", "p"), tools) is None


def test_no_proposal_without_an_established_cause():
    tools = deployment_tools(owned(ready=False))
    assert derive_proposal(rca("Deployment", "payments-api", classification="UNKNOWN"), tools) is None
    assert derive_proposal(rca("Deployment", "payments-api", severity="info"), tools) is None
    assert derive_proposal(rca("Node", "node-1"), tools) is None
    tools.get_deployment.side_effect = KubernetesToolError("RESOURCE_NOT_FOUND", "missing", 404)
    assert derive_proposal(rca("Deployment", "ghost"), tools) is None


# --------------------------------------------------------------------------- FR-5.2 full loop
async def test_investigation_creates_records_and_approval_closes_the_loop(async_client, db_session, connected, monkeypatch):
    connected.tools.get_deployment.return_value = DeploymentOutput(name="payments-api", namespace="prod",
        replicas=2, ready_replicas=0, updated_replicas=2, available_replicas=0, unavailable_replicas=2)
    connected.tools.list_pods.return_value = PodsOutput(items=[owned(ready=False)])
    monkeypatch.setattr("app.api.v1.endpoints.agent.agent.investigate", lambda question, tools: rca("Deployment", "payments-api"))

    response = await async_client.post("/api/v1/agent/investigate", json={"question": "Why is payments failing?"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["proposal"]["action"] == "restart_deployment"
    assert body["failure_mode"] == "unready_running" and body["proposal_note"] is None
    assert body["incident_id"] and body["recommendation_id"] and body["action_id"]

    pending = (await async_client.get("/api/v1/actions", params={"status": "pending_approval"})).json()
    assert [item["id"] for item in pending] == [body["action_id"]]
    assert len((await async_client.get("/api/v1/incidents")).json()) == 1
    assert len((await async_client.get("/api/v1/recommendations")).json()) == 1

    # A mismatching request is refused.
    bad = await async_client.post("/api/v1/actions/remediate",
                                  json=remediation_body(resource_name="other", action_id=body["action_id"]))
    assert bad.json()["error"]["code"] == "ACTION_MISMATCH"

    connected.remediation.restart_deployment.return_value = {
        "status": "SUCCESS", "verified": True, "verification": "ok", "resource": "deployment/prod/payments-api"}
    approved = await async_client.post("/api/v1/actions/remediate", json=remediation_body(action_id=body["action_id"]))
    assert approved.status_code == 200
    assert approved.json()["action_id"] == body["action_id"]

    action = await db_session.get(Action, body["action_id"])
    incident = await db_session.get(Incident, body["incident_id"])
    recommendation = await db_session.get(Recommendation, body["recommendation_id"])
    assert action.status == "completed" and action.verification_status == "verified_healthy"
    assert incident.status == "resolved"
    assert recommendation.status == "approved"

    again = await async_client.post("/api/v1/actions/remediate", json=remediation_body(action_id=body["action_id"]))
    assert again.status_code == 409 and again.json()["error"]["code"] == "ACTION_NOT_PENDING"

    actions_logged = [row.action for row in await audit_rows(db_session)]
    assert actions_logged.count("agent.investigate") == 1


async def test_crash_loop_investigation_explains_why_nothing_is_proposed(async_client, db_session, connected, monkeypatch):
    """Point 2 of the review: never offer a restart that is bound to end FAILED."""
    connected.tools.get_deployment.return_value = DeploymentOutput(name="payments-api", namespace="prod",
        replicas=2, ready_replicas=0, updated_replicas=2, available_replicas=0, unavailable_replicas=2)
    connected.tools.list_pods.return_value = PodsOutput(items=[owned(ready=False, waiting="CrashLoopBackOff")])
    monkeypatch.setattr("app.api.v1.endpoints.agent.agent.investigate", lambda question, tools: rca("Deployment", "payments-api"))

    body = (await async_client.post("/api/v1/agent/investigate", json={"question": "Why is payments crashing?"})).json()
    assert body["proposal"] is None and body["action_id"] is None
    assert body["failure_mode"] == "crash_loop"
    assert "already restarting" in body["proposal_note"]
    assert (await async_client.get("/api/v1/actions")).json() == []
    incident = await db_session.get(Incident, body["incident_id"])
    assert "already restarting" in incident.recommended_action


def test_oomkilled_crash_loop_explains_memory_limit():
    oom = PodOutput(name="p", namespace="prod", phase="Running", node_name=None, start_time=None,
                    containers=[ContainerStatusOutput(name="app", ready=False, restart_count=4, state="waiting",
                                                      reason="CrashLoopBackOff", last_terminated_reason="OOMKilled",
                                                      last_exit_code=137)],
                    container_count=1, reason=None, owner_kind="ReplicaSet", owner_name="payments-api-7d9f8c")
    decision = evaluate_remediation(rca("Deployment", "payments-api"), deployment_tools(oom))
    assert decision.proposal is None and decision.failure_mode == "crash_loop"
    assert "OOMKilled" in decision.note and "limits.memory" in decision.note


def test_healthy_cluster_answer_says_healthy_even_when_cause_is_unknown():
    decision = evaluate_remediation(rca("Deployment", "payments-api", severity="info", classification="UNKNOWN"), Mock())
    assert decision.proposal is None and decision.failure_mode == "healthy" and "healthy" in decision.note
