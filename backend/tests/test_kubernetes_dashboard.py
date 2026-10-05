from types import SimpleNamespace as Obj
from unittest.mock import Mock

from app.kubernetes.session import ActiveClusterSession
from app.kubernetes.tools import KubernetesReadOnlyTools
from app.schemas.kubernetes_tools import (
    DeploymentOutput, EventOutput, EventsOutput, NamespaceOutput, NamespacesOutput,
    PodOutput, PodsOutput, DeploymentsOutput,
)
from app.services.kubernetes_dashboard import get_cluster_overview, get_workloads


def test_overview_aggregates_live_tool_results():
    tools = Mock(spec=KubernetesReadOnlyTools)
    tools.get_cluster_info.return_value = Obj(version="v1.31.2", node_count=2, namespace_count=1)
    tools.list_namespaces.return_value = NamespacesOutput(items=[NamespaceOutput(name="default", status="Active", created_at=None)])
    tools.list_nodes.return_value.items = [Obj(ready=True), Obj(ready=True)]
    pod = PodOutput(name="pod", namespace="default", phase="Running", node_name="node", start_time=None, containers=[], container_count=1, reason=None)
    tools.list_pods.return_value = PodsOutput(items=[pod, pod, pod])
    tools.get_unhealthy_pods.return_value = PodsOutput(items=[pod])
    tools.get_recent_cluster_events.return_value = EventsOutput(items=[EventOutput(
        name="event", namespace="default", involved_kind="Pod", involved_name="pod",
        type="Normal", reason="Started", message="ok", count=1, event_time=None,
    )])

    result = get_cluster_overview(tools, "local-kind")
    assert result.name == "local-kind"
    assert result.health == "Degraded"
    assert result.kubernetes_version == "v1.31.2"
    assert result.ready_node_count == 2
    assert result.total_pods == 3
    assert result.unhealthy_pod_count == 1
    assert len(result.recent_events) == 1


def test_workloads_gathers_pods_and_deployments_per_namespace():
    tools = Mock(spec=KubernetesReadOnlyTools)
    tools.list_namespaces.return_value = NamespacesOutput(items=[
        NamespaceOutput(name="default", status="Active", created_at=None),
        NamespaceOutput(name="system", status="Active", created_at=None),
    ])
    pod_a = PodOutput(name="pod-a", namespace="default", phase="Running", node_name="node", start_time=None, containers=[], container_count=1, reason=None)
    pod_b = PodOutput(name="pod-b", namespace="system", phase="Running", node_name="node", start_time=None, containers=[], container_count=1, reason=None)
    deployment = DeploymentOutput(name="deployment-a", namespace="default", replicas=1, ready_replicas=1, updated_replicas=1, available_replicas=1, unavailable_replicas=0)
    tools.list_pods.side_effect = [PodsOutput(items=[pod_a]), PodsOutput(items=[pod_b])]
    tools.list_deployments.side_effect = [DeploymentsOutput(items=[deployment]), DeploymentsOutput(items=[])]

    result = get_workloads(tools)
    assert [pod.name for pod in result.pods] == ["pod-a", "pod-b"]
    assert [deployment.name for deployment in result.deployments] == ["deployment-a"]
    assert tools.list_pods.call_count == 2
    assert tools.list_deployments.call_count == 2


def test_active_session_keeps_only_tool_client_and_clears_on_shutdown(monkeypatch):
    class FakeTools:
        def __init__(self, kubeconfig):
            self.received_kubeconfig = kubeconfig
            self.closed = False

        def get_cluster_info(self):
            return Obj(version="v1.31.2", node_count=1, namespace_count=2)

        def close(self):
            self.closed = True

    monkeypatch.setattr("app.kubernetes.session.KubernetesReadOnlyTools", FakeTools)
    session = ActiveClusterSession()
    connected = session.connect("secret-kubeconfig", "demo")
    assert connected.name == "demo"
    assert connected.node_count == 1
    assert "secret-kubeconfig" not in connected.model_dump_json()
    old = session._tools
    session.close()
    assert old.closed is True
