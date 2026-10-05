"""Small read-only aggregations for the Overview and Workloads pages."""

from app.kubernetes.tools import KubernetesReadOnlyTools
from app.schemas.kubernetes_dashboard import ClusterOverviewOutput, WorkloadsDashboardOutput


def get_cluster_overview(tools: KubernetesReadOnlyTools, name: str) -> ClusterOverviewOutput:
    info = tools.get_cluster_info()
    namespaces = tools.list_namespaces().items
    ready_node_count = sum(1 for node in tools.list_nodes().items if node.ready)
    total_pods = sum(len(tools.list_pods(namespace.name).items) for namespace in namespaces)
    unhealthy = tools.get_unhealthy_pods().items
    recent_events = tools.get_recent_cluster_events(limit=20).items
    return ClusterOverviewOutput(
        name=name,
        health="Healthy" if info.node_count > 0 and ready_node_count == info.node_count and len(unhealthy) == 0 else "Degraded",
        kubernetes_version=info.version,
        node_count=info.node_count,
        ready_node_count=ready_node_count,
        namespace_count=info.namespace_count,
        total_pods=total_pods,
        unhealthy_pod_count=len(unhealthy),
        recent_events=recent_events,
    )


def get_workloads(tools: KubernetesReadOnlyTools) -> WorkloadsDashboardOutput:
    namespaces = tools.list_namespaces().items
    pods = []
    deployments = []
    for namespace in namespaces:
        pods.extend(tools.list_pods(namespace.name).items)
        deployments.extend(tools.list_deployments(namespace.name).items)
    return WorkloadsDashboardOutput(namespaces=namespaces, pods=pods, deployments=deployments)
