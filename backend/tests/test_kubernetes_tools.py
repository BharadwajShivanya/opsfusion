"""Unit tests for the explicit, read-only Kubernetes tool layer."""

from datetime import datetime, timezone
from types import SimpleNamespace as Obj
from unittest.mock import Mock

import pytest
from kubernetes.client.exceptions import ApiException
from urllib3.exceptions import HTTPError

from app.kubernetes.tools import (
    KUBERNETES_TOOL_SCHEMAS,
    KubernetesReadOnlyTools,
    KubernetesToolError,
    describe_kubernetes_tools,
)


@pytest.fixture
def tools():
    instance = object.__new__(KubernetesReadOnlyTools)
    instance._api_client = Mock()
    instance._core = Mock()
    instance._apps = Mock()
    instance._version = Mock()
    instance._timeout = 3.0
    return instance


def _pod(name="demo", namespace="default", phase="Running", ready=True):
    return Obj(
        metadata=Obj(name=name, namespace=namespace),
        spec=Obj(node_name="node-1", containers=[Obj(name="app")]),
        status=Obj(
            phase=phase,
            start_time=None,
            reason=None,
            container_statuses=[Obj(
                name="app", ready=ready, restart_count=2,
                state=Obj(running=Obj(), waiting=None, terminated=None),
            )],
        ),
    )


def _event(name="e1", when=None):
    return Obj(
        metadata=Obj(name=name, namespace="default", creation_timestamp=when),
        involved_object=Obj(kind="Pod", name="demo"), type="Warning", reason="BackOff",
        message="container restarting", count=2, event_time=when, last_timestamp=None,
    )


def test_get_cluster_info_reads_version_nodes_and_namespaces(tools):
    tools._version.get_code.return_value = Obj(git_version="v1.31.2", password="not-returned")
    tools._core.list_node.return_value = Obj(items=[1, 2])
    tools._core.list_namespace.return_value = Obj(items=[1, 2, 3])
    result = tools.get_cluster_info()
    assert result.model_dump() == {
        "name": "Kubernetes cluster", "version": "v1.31.2", "node_count": 2, "namespace_count": 3
    }
    tools._version.get_code.assert_called_once_with(_request_timeout=3.0)


def test_list_namespaces_returns_only_safe_metadata(tools):
    tools._core.list_namespace.return_value = Obj(items=[Obj(
        metadata=Obj(name="default", creation_timestamp=None, annotations={"sensitive": "hidden"}),
        status=Obj(phase="Active"),
    )])
    result = tools.list_namespaces()
    assert result.items[0].model_dump() == {"name": "default", "status": "Active", "created_at": None}


def test_list_nodes_extracts_ready_roles_and_capacity(tools):
    tools._core.list_node.return_value = Obj(items=[Obj(
        metadata=Obj(name="node-1", labels={"node-role.kubernetes.io/control-plane": ""}),
        status=Obj(
            conditions=[Obj(type="Ready", status="True")],
            capacity={"cpu": "4", "memory": "8Gi"},
            node_info=Obj(kubelet_version="v1.31.2", os_image="Linux"),
        ),
    )])
    result = tools.list_nodes()
    assert result.items[0].ready is True
    assert result.items[0].roles == ["control-plane"]
    assert result.items[0].capacity_memory == "8Gi"


def test_list_pods_is_namespace_scoped(tools):
    tools._core.list_namespaced_pod.return_value = Obj(items=[_pod()])
    result = tools.list_pods("default")
    assert result.items[0].name == "demo"
    tools._core.list_namespaced_pod.assert_called_once_with(namespace="default", _request_timeout=3.0)


def test_get_pod_returns_container_status(tools):
    tools._core.read_namespaced_pod.return_value = _pod()
    result = tools.get_pod("default", "demo")
    assert result.containers[0].restart_count == 2
    assert result.containers[0].state == "running"


def test_get_pod_logs_bounds_lines_and_output(tools):
    tools._core.read_namespaced_pod_log.return_value = "x" * 20_001
    result = tools.get_pod_logs("default", "demo", tail_lines=25)
    assert len(result.logs) == 20_000
    assert result.truncated is True
    tools._core.read_namespaced_pod_log.assert_called_once_with(
        name="demo", namespace="default", tail_lines=25, timestamps=True, _request_timeout=3.0
    )


def test_get_pod_events_filters_to_the_pod(tools):
    tools._core.list_namespaced_event.return_value = Obj(items=[_event()])
    result = tools.get_pod_events("default", "demo")
    assert result.items[0].reason == "BackOff"
    tools._core.list_namespaced_event.assert_called_once_with(
        namespace="default", field_selector="involvedObject.name=demo,involvedObject.kind=Pod",
        _request_timeout=3.0,
    )


def test_get_namespace_events_lists_namespace_events(tools):
    tools._core.list_namespaced_event.return_value = Obj(items=[_event()])
    assert len(tools.get_namespace_events("default").items) == 1
    tools._core.list_namespaced_event.assert_called_once_with(
        namespace="default", field_selector=None, _request_timeout=3.0,
    )


def test_get_deployment_returns_replica_counts(tools):
    tools._apps.read_namespaced_deployment.return_value = Obj(
        metadata=Obj(name="api", namespace="default"), spec=Obj(replicas=3),
        status=Obj(ready_replicas=2, updated_replicas=3, available_replicas=2),
    )
    result = tools.get_deployment("default", "api")
    assert result.replicas == 3
    assert result.unavailable_replicas == 1


def test_list_deployments_is_namespace_scoped(tools):
    tools._apps.list_namespaced_deployment.return_value = Obj(items=[Obj(
        metadata=Obj(name="api", namespace="default"), spec=Obj(replicas=2),
        status=Obj(ready_replicas=1, updated_replicas=2, available_replicas=1),
    )])
    result = tools.list_deployments("default")
    assert result.items[0].name == "api"
    assert result.items[0].unavailable_replicas == 1
    tools._apps.list_namespaced_deployment.assert_called_once_with(namespace="default", _request_timeout=3.0)


def test_get_unhealthy_pods_finds_pending_and_unready(tools):
    tools._core.list_pod_for_all_namespaces.return_value = Obj(items=[
        _pod("healthy", phase="Running", ready=True),
        _pod("pending", phase="Pending", ready=False),
        _pod("unready", phase="Running", ready=False),
    ])
    result = tools.get_unhealthy_pods()
    assert [pod.name for pod in result.items] == ["pending", "unready"]


def test_recent_cluster_events_are_sorted_and_limited(tools):
    old = datetime(2026, 1, 1, tzinfo=timezone.utc)
    newest = datetime(2026, 1, 2, tzinfo=timezone.utc)
    tools._core.list_event_for_all_namespaces.return_value = Obj(items=[
        _event("old", old), _event("new", newest)
    ])
    result = tools.get_recent_cluster_events(limit=1)
    assert [event.name for event in result.items] == ["new"]


@pytest.mark.parametrize(
    ("exception", "code", "status"),
    [
        (ApiException(status=401), "AUTHENTICATION_FAILED", 401),
        (ApiException(status=403), "RBAC_PERMISSION_DENIED", 403),
        (ApiException(status=404), "RESOURCE_NOT_FOUND", 404),
        (TimeoutError(), "CLUSTER_TIMEOUT", 504),
    ],
)
def test_api_failures_are_mapped_to_safe_tool_errors(tools, exception, code, status):
    tools._core.list_namespace.side_effect = exception
    with pytest.raises(KubernetesToolError) as caught:
        tools.list_namespaces()
    assert caught.value.code == code
    assert caught.value.status_code == status
    assert "https://" not in str(caught.value)


def test_invalid_log_limit_is_rejected_before_api_call(tools):
    with pytest.raises(KubernetesToolError) as caught:
        tools.get_pod_logs("default", "demo", tail_lines=10_001)
    assert caught.value.code == "INVALID_TOOL_INPUT"
    tools._core.read_namespaced_pod_log.assert_not_called()


def test_network_errors_do_not_leak_client_details(tools):
    tools._core.list_namespace.side_effect = HTTPError("private endpoint and token")
    with pytest.raises(KubernetesToolError) as caught:
        tools.list_namespaces()
    assert caught.value.code == "KUBERNETES_UNREACHABLE"
    assert "private endpoint" not in str(caught.value)


def test_all_tools_publish_input_and_output_schemas():
    names = {
        "get_cluster_info", "list_namespaces", "list_nodes", "list_pods", "get_pod",
        "get_pod_logs", "get_pod_events", "get_namespace_events", "get_deployment",
        "get_unhealthy_pods", "get_recent_cluster_events", "list_deployments",
    }
    schemas = describe_kubernetes_tools()
    assert set(KUBERNETES_TOOL_SCHEMAS) == names
    assert set(schemas) == names
    assert all("input" in schema and "output" in schema for schema in schemas.values())


def test_container_last_termination_reason_is_reported():
    from types import SimpleNamespace as O
    status = O(name="app", ready=False, restart_count=3,
               state=O(running=None, waiting=O(reason="CrashLoopBackOff"), terminated=None),
               last_state=O(terminated=O(reason="OOMKilled", exit_code=137)))
    out = KubernetesReadOnlyTools._container_status(status)
    assert (out.reason, out.last_terminated_reason, out.last_exit_code) == ("CrashLoopBackOff", "OOMKilled", 137)
