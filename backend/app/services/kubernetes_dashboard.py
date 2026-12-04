"""Small read-only aggregations for the Overview and Workloads pages."""

from app.kubernetes.tools import KubernetesReadOnlyTools
from app.schemas.kubernetes_dashboard import ClusterOverviewOutput, WorkloadsDashboardOutput

# FR-2.1: chronological list of the latest 200 cluster events.
OVERVIEW_EVENT_LIMIT = 200


def classify_health(node_count: int, ready_nodes: int, unhealthy_pods: int) -> str:
    """FR-2.1 health: Healthy / Degraded / Unhealthy.

    * Unhealthy - no nodes, no ready nodes, or fewer than half the nodes ready.
    * Degraded  - some node not ready, or at least one unhealthy pod.
    * Healthy   - everything ready and no unhealthy pods.
    """
    if node_count == 0 or ready_nodes == 0 or ready_nodes * 2 < node_count:
        return "Unhealthy"
    if ready_nodes < node_count or unhealthy_pods > 0:
        return "Degraded"
    return "Healthy"


def get_cluster_overview(tools: KubernetesReadOnlyTools, name: str) -> ClusterOverviewOutput:
    info = tools.get_cluster_info()
    ready_node_count = sum(1 for node in tools.list_nodes().items if node.ready)
    # One API call for all pods instead of one call per namespace.
    total_pods = len(tools.list_all_pods().items)
    unhealthy = tools.get_unhealthy_pods().items
    recent_events = tools.get_recent_cluster_events(limit=OVERVIEW_EVENT_LIMIT).items
    return ClusterOverviewOutput(
        name=name,
        health=classify_health(info.node_count, ready_node_count, len(unhealthy)),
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
