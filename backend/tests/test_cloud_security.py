"""Tests for the Cloud Security Agent scanner, grounded analyzer, and API endpoints."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock

from botocore.exceptions import ClientError
import pytest
from sqlalchemy import select

from app.agents.cloud_security import CloudSecurityAgent
from app.core.config import Settings
from app.kubernetes import session as session_module
from app.models.audit import AuditLog
from app.schemas.cloud_security import CloudSecurityScanRequest
from app.schemas.cluster_connection import ClusterConnectResponse
from app.schemas.kubernetes_tools import ContainerStatusOutput, PodOutput, PodsOutput
from app.services.cloud_security import scan_cloud_security


def _client_error(code: str, op: str = "TestOp") -> ClientError:
    return ClientError({"Error": {"Code": code, "Message": code}}, op)


def _mock_boto_session(*, access_denied_iam: bool = False):
    sts = Mock()
    sts.get_caller_identity.return_value = {
        "Account": "111122223333",
        "Arn": "arn:aws:iam::111122223333:user/security-audit",
    }

    iam = Mock()
    if access_denied_iam:
        iam.get_account_summary.side_effect = _client_error("AccessDenied", "GetAccountSummary")
        iam.get_account_password_policy.side_effect = _client_error("AccessDenied", "GetAccountPasswordPolicy")
        iam.list_users.side_effect = _client_error("AccessDenied", "ListUsers")
    else:
        iam.get_account_summary.return_value = {
            "SummaryMap": {"AccountMFAEnabled": 0, "AccountAccessKeysPresent": 1}
        }
        iam.get_account_password_policy.side_effect = _client_error("NoSuchEntity", "GetAccountPasswordPolicy")
        iam.list_users.return_value = {"Users": [{"UserName": "alice"}]}
        iam.get_login_profile.return_value = {"LoginProfile": {"UserName": "alice"}}
        iam.list_mfa_devices.return_value = {"MFADevices": []}
        iam.list_access_keys.return_value = {
            "AccessKeyMetadata": [
                {
                    "Status": "Active",
                    "CreateDate": datetime.now(timezone.utc) - timedelta(days=120),
                }
            ]
        }

    s3 = Mock()
    s3.list_buckets.return_value = {"Buckets": [{"Name": "raw-public-logs"}]}
    s3.get_public_access_block.side_effect = _client_error("NoSuchPublicAccessBlockConfiguration")
    s3.get_bucket_encryption.side_effect = _client_error("ServerSideEncryptionConfigurationNotFoundError")

    ec2 = Mock()
    ec2.describe_volumes.return_value = {
        "Volumes": [{"VolumeId": "vol-0abc123", "Encrypted": False}]
    }
    ec2.describe_security_groups.return_value = {
        "SecurityGroups": [
            {
                "GroupId": "sg-0bad123",
                "GroupName": "web-ssh",
                "IpPermissions": [
                    {
                        "IpProtocol": "tcp",
                        "FromPort": 22,
                        "ToPort": 22,
                        "IpRanges": [{"CidrIp": "0.0.0.0/0"}],
                        "Ipv6Ranges": [],
                    }
                ],
            }
        ]
    }

    cloudtrail = Mock()
    cloudtrail.describe_trails.return_value = {"trailList": []}

    clients = {"sts": sts, "iam": iam, "s3": s3, "ec2": ec2, "cloudtrail": cloudtrail}
    session = Mock()
    session.client.side_effect = lambda service, **_: clients[service]
    return session


def test_scan_cloud_security_detects_aws_and_k8s_findings(monkeypatch):
    monkeypatch.setattr(
        "app.services.cloud_security.build_boto_session",
        lambda **_: _mock_boto_session(),
    )

    tools = Mock()
    tools.list_all_pods.return_value = PodsOutput(
        items=[
            PodOutput(
                name="debug-pod",
                namespace="default",
                phase="Running",
                node_name="node-1",
                start_time=None,
                containers=[
                    ContainerStatusOutput(name="app", ready=True, restart_count=0, state="running", reason=None)
                ],
                container_count=1,
                reason=None,
            )
        ]
    )
    tools.get_unhealthy_pods.return_value = PodsOutput(items=[])
    handle = session_module._ClusterHandle(
        tools,
        Mock(),
        ClusterConnectResponse(
            id="c1", name="kind-demo", status="connected", version="v1.31", node_count=1, namespace_count=2
        ),
    )
    monkeypatch.setattr(session_module.active_cluster, "_handle", handle)

    res = scan_cloud_security(CloudSecurityScanRequest(region="us-east-1", include_kubernetes=True))

    assert res.accountId == "111122223333"
    assert res.kubernetesIncluded is True
    assert res.failedChecks >= 6
    assert res.postureScore < 50

    by_id = {f.id: f for f in res.findings}
    assert by_id["IAM-001"].status == "fail"
    assert by_id["IAM-002"].status == "fail"
    assert by_id["IAM-004"].status == "fail" and "alice" in by_id["IAM-004"].evidence
    assert by_id["IAM-005"].status == "warning"
    assert by_id["STG-001"].status == "fail" and "raw-public-logs" in by_id["STG-001"].evidence
    assert by_id["STG-003"].status == "fail" and "vol-0abc123" in by_id["STG-003"].evidence
    assert by_id["NET-001"].status == "fail" and "SSH:22" in by_id["NET-001"].evidence
    assert by_id["LOG-001"].status == "fail"
    assert by_id["K8S-001"].status == "warning" and "debug-pod" in by_id["K8S-001"].evidence


def test_scan_handles_iam_access_denied_gracefully(monkeypatch):
    monkeypatch.setattr(
        "app.services.cloud_security.build_boto_session",
        lambda **_: _mock_boto_session(access_denied_iam=True),
    )
    monkeypatch.setattr(session_module.active_cluster, "_handle", None)

    res = scan_cloud_security(CloudSecurityScanRequest(include_kubernetes=True))
    assert res.kubernetesIncluded is False
    assert any("AccessDenied" in w for w in res.permissionWarnings)
    assert any(f.id == "NET-001" for f in res.findings)


def test_cloud_security_agent_deterministic_and_llm_filtering(monkeypatch):
    monkeypatch.setattr(
        "app.services.cloud_security.build_boto_session",
        lambda **_: _mock_boto_session(),
    )
    monkeypatch.setattr(session_module.active_cluster, "_handle", None)
    scan = scan_cloud_security()

    # Deterministic mode (no LLM key configured)
    agent = CloudSecurityAgent(Settings(LLM_API_KEY=None))
    det = agent.analyze("Check my S3 storage risks", scan)
    assert det.mode == "deterministic"
    assert any(fid.startswith("STG-") for fid in det.cited_finding_ids)
    assert len(det.priority_actions) >= 1

    # LLM mode filters out non-existent finding IDs
    llm_settings = Settings(
        LLM_API_KEY="test-key",
        LLM_BASE_URL="https://api.example.com/v1",
        LLM_MODEL="gpt-4o-mini",
    )
    llm_agent = CloudSecurityAgent(llm_settings)
    fake_resp = Mock()
    fake_resp.json.return_value = {
        "choices": [
            {
                "message": {
                    "content": (
                        '{"answer": "Fix SSH exposure first.", '
                        '"priority_actions": ["Restrict sg-0bad123 port 22"], '
                        '"cited_finding_ids": ["NET-001", "FAKE-999"]}'
                    )
                }
            }
        ]
    }
    fake_resp.raise_for_status = Mock()

    class FakeClient:
        def __init__(self, **_):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return None

        def post(self, *_, **__):
            return fake_resp

    monkeypatch.setattr("app.agents.cloud_security.httpx.Client", FakeClient)
    llm_res = llm_agent.analyze("What should I fix first?", scan)
    assert llm_res.mode == "llm"
    assert llm_res.cited_finding_ids == ["NET-001"]


async def test_security_endpoints_and_audit_without_secrets(async_client, db_session, monkeypatch):
    monkeypatch.setattr(
        "app.services.cloud_security.build_boto_session",
        lambda **_: _mock_boto_session(),
    )
    monkeypatch.setattr(session_module.active_cluster, "_handle", None)

    scan_resp = await async_client.post(
        "/api/v1/security/scan",
        json={
            "aws_access_key_id": "AKIAFAKEKEY123",
            "aws_secret_access_key": "super-secret-value-never-log",
            "region": "us-east-1",
            "include_kubernetes": False,
        },
    )
    assert scan_resp.status_code == 200, scan_resp.text
    scan_data = scan_resp.json()
    assert scan_data["accountId"] == "111122223333"
    assert "super-secret-value-never-log" not in scan_resp.text

    analyze_resp = await async_client.post(
        "/api/v1/security/analyze",
        json={"question": "What are my critical risks?", "scan": scan_data},
    )
    assert analyze_resp.status_code == 200, analyze_resp.text
    analyze_data = analyze_resp.json()
    assert analyze_data["answer"]
    assert analyze_data["cited_finding_ids"]

    audits = (await db_session.execute(select(AuditLog).order_by(AuditLog.timestamp))).scalars().all()
    assert [a.action for a in audits] == ["security.scan", "security.analyze"]
    serialized = "".join((a.details or "") + (a.extra_metadata or "") for a in audits)
    assert "super-secret-value-never-log" not in serialized
    assert "AKIAFAKEKEY123" not in serialized
