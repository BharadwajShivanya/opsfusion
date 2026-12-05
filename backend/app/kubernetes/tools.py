"""Bounded, read-only operations over the official Kubernetes Python client."""

from datetime import datetime
from typing import Any, Callable, TypeVar

from kubernetes import client
from kubernetes.client.exceptions import ApiException
from urllib3.exceptions import HTTPError, TimeoutError as Urllib3TimeoutError

from app.kubernetes.connection import ClusterConnectionError, create_api_client_from_kubeconfig
from app.schemas.kubernetes_tools import (
    ClusterInfoOutput,
    ContainerStatusOutput,
    DeploymentInput,
    DeploymentOutput,
    DeploymentsOutput,
    EmptyToolInput,
    EventOutput,
    EventsOutput,
    NamespaceInput,
    NamespaceOutput,
    NamespacesOutput,
    NodeOutput,
    NodesOutput,
    PodInput,
    PodLogsOutput,
    PodLogsInput,
    PodOutput,
    PodsOutput,
    RecentEventsInput,
)

_T = TypeVar("_T")
_MAX_LOG_CHARS = 20_000
_UNHEALTHY_WAIT_REASONS = {
    "CrashLoopBackOff",
    "CreateContainerConfigError",
    "CreateContainerError",
    "ErrImagePull",
    "ImagePullBackOff",
    "InvalidImageName",
}

# Machine-readable contracts for consumers that may expose these fixed tools later.
KUBERNETES_TOOL_SCHEMAS = {
    "get_cluster_info": (EmptyToolInput, ClusterInfoOutput),
    "list_namespaces": (EmptyToolInput, NamespacesOutput),
    "list_nodes": (EmptyToolInput, NodesOutput),
    "list_pods": (NamespaceInput, PodsOutput),
    "get_pod": (PodInput, PodOutput),
    "get_pod_logs": (PodLogsInput, PodLogsOutput),
    "get_pod_events": (PodInput, EventsOutput),
    "get_namespace_events": (NamespaceInput, EventsOutput),
    "get_deployment": (DeploymentInput, DeploymentOutput),
    "list_deployments": (NamespaceInput, DeploymentsOutput),
    "get_unhealthy_pods": (EmptyToolInput, PodsOutput),
    "get_recent_cluster_events": (RecentEventsInput, EventsOutput),
}


def describe_kubernetes_tools() -> dict[str, dict[str, Any]]:
    """Return JSON Schemas for each fixed tool input and safe output."""
    return {
        name: {"input": input_schema.model_json_schema(), "output": output_schema.model_json_schema()}
        for name, (input_schema, output_schema) in KUBERNETES_TOOL_SCHEMAS.items()
    }


class KubernetesToolError(Exception):
    """Sanitized error returned by a read-only Kubernetes tool."""

    def __init__(self, code: str, message: str, status_code: int = 502):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


class KubernetesReadOnlyTools:
    """Read Kubernetes through fixed client methods; no shell or arbitrary API path."""

    def __init__(self, kubeconfig: str, timeout_seconds: float = 5.0):
        try:
            self._api_client = create_api_client_from_kubeconfig(kubeconfig)
        except ClusterConnectionError as exc:
            raise KubernetesToolError(exc.code, str(exc), exc.status_code) from None
        self._core = client.CoreV1Api(self._api_client)
        self._apps = client.AppsV1Api(self._api_client)
        self._version = client.VersionApi(self._api_client)
        self._timeout = timeout_seconds

    def close(self) -> None:
        self._api_client.close()

    def __enter__(self) -> "KubernetesReadOnlyTools":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def _call(self, operation: Callable[[], _T]) -> _T:
        try:
            return operation()
        except ApiException as exc:
            if exc.status == 401:
                raise KubernetesToolError("AUTHENTICATION_FAILED", "Kubernetes rejected the supplied credentials.", 401) from None
            if exc.status == 403:
                raise KubernetesToolError("RBAC_PERMISSION_DENIED", "The connected identity lacks permission for this read operation.", 403) from None
            if exc.status == 404:
                raise KubernetesToolError("RESOURCE_NOT_FOUND", "The requested Kubernetes resource was not found.", 404) from None
            if exc.status in (408, 504):
                raise KubernetesToolError("CLUSTER_TIMEOUT", "The Kubernetes API request timed out.", 504) from None
            raise KubernetesToolError("KUBERNETES_API_ERROR", "The Kubernetes API rejected the read request.", 502) from None
        except (TimeoutError, Urllib3TimeoutError):
            raise KubernetesToolError("CLUSTER_TIMEOUT", "The Kubernetes API request timed out.", 504) from None
        except HTTPError:
            raise KubernetesToolError("KUBERNETES_UNREACHABLE", "The Kubernetes API could not be reached.", 502) from None
        except Exception as exc:
            # Avoid returning exception strings, which may include endpoints or credentials.
            if "timeout" in type(exc).__name__.lower():
                raise KubernetesToolError("CLUSTER_TIMEOUT", "The Kubernetes API request timed out.", 504) from None
            raise KubernetesToolError("KUBERNETES_API_ERROR", "The Kubernetes read operation failed.", 502) from None

    def _timeout_args(self) -> dict[str, float]:
        return {"_request_timeout": self._timeout}

    @staticmethod
    def _time(value: Any) -> datetime | None:
        return value if isinstance(value, datetime) else None

    @staticmethod
    def _container_status(status: Any) -> ContainerStatusOutput:
        state_obj = getattr(status, "state", None)
        state = "unknown"
        reason = None
        for state_name in ("running", "waiting", "terminated"):
            part = getattr(state_obj, state_name, None) if state_obj else None
            if part is not None:
                state = state_name
                reason = getattr(part, "reason", None)
                break
        last = getattr(getattr(status, "last_state", None), "terminated", None)
        last_reason = getattr(last, "reason", None) if last is not None else None
        last_code = getattr(last, "exit_code", None) if last is not None else None
        return ContainerStatusOutput(
            name=str(getattr(status, "name", "")),
            ready=bool(getattr(status, "ready", False)),
            restart_count=int(getattr(status, "restart_count", 0) or 0),
            state=state,
            reason=str(reason)[:256] if reason else None,
            last_terminated_reason=str(last_reason)[:256] if isinstance(last_reason, str) else None,
            last_exit_code=int(last_code) if isinstance(last_code, int) else None,
        )

    @classmethod
    def _pod(cls, pod: Any) -> PodOutput:
        metadata = getattr(pod, "metadata", None)
        status = getattr(pod, "status", None)
        container_statuses = getattr(status, "container_statuses", None) or []
        spec_containers = getattr(getattr(pod, "spec", None), "containers", None) or []
        owners = getattr(metadata, "owner_references", None) or []
        controller = next((ref for ref in owners if getattr(ref, "controller", False) is True), None)
        return PodOutput(
            name=str(getattr(metadata, "name", "")),
            namespace=str(getattr(metadata, "namespace", "")),
            phase=getattr(status, "phase", None),
            node_name=getattr(getattr(pod, "spec", None), "node_name", None),
            start_time=cls._time(getattr(status, "start_time", None)),
            containers=[cls._container_status(item) for item in container_statuses],
            container_count=len(spec_containers) or len(container_statuses),
            reason=(str(status.reason)[:256] if getattr(status, "reason", None) else None),
            owner_kind=(str(controller.kind) if controller is not None and isinstance(getattr(controller, "kind", None), str) else None),
            owner_name=(str(controller.name) if controller is not None and isinstance(getattr(controller, "name", None), str) else None),
        )

    @staticmethod
    def _event(event: Any) -> EventOutput:
        metadata = getattr(event, "metadata", None)
        involved = getattr(event, "involved_object", None)
        event_time = (
            getattr(event, "event_time", None)
            or getattr(event, "last_timestamp", None)
            or getattr(metadata, "creation_timestamp", None)
        )
        return EventOutput(
            name=str(getattr(metadata, "name", "")),
            namespace=getattr(metadata, "namespace", None),
            involved_kind=getattr(involved, "kind", None),
            involved_name=getattr(involved, "name", None),
            type=getattr(event, "type", None),
            reason=(str(event.reason)[:256] if getattr(event, "reason", None) else None),
            message=(str(event.message)[:4000] if getattr(event, "message", None) else ""),
            count=max(0, int(getattr(event, "count", 1) or 0)),
            event_time=event_time if isinstance(event_time, datetime) else None,
        )

    def get_cluster_info(self) -> ClusterInfoOutput:
        """Input: none. Output: server version and node/namespace counts."""
        def read() -> ClusterInfoOutput:
            version = self._version.get_code(**self._timeout_args())
            nodes = self._core.list_node(**self._timeout_args())
            namespaces = self._core.list_namespace(**self._timeout_args())
            return ClusterInfoOutput(
                name="Kubernetes cluster",
                version=getattr(version, "git_version", None),
                node_count=len(nodes.items),
                namespace_count=len(namespaces.items),
            )
        return self._call(read)

    def list_namespaces(self) -> NamespacesOutput:
        """Input: none. Output: namespace name, lifecycle status and creation time."""
        def read() -> NamespacesOutput:
            result = self._core.list_namespace(**self._timeout_args())
            return NamespacesOutput(items=[
                NamespaceOutput(
                    name=str(item.metadata.name),
                    status=getattr(getattr(item, "status", None), "phase", None),
                    created_at=self._time(getattr(item.metadata, "creation_timestamp", None)),
                ) for item in result.items
            ])
        return self._call(read)

    def list_nodes(self) -> NodesOutput:
        """Input: none. Output: safe node readiness and capacity metadata."""
        def read() -> NodesOutput:
            result = self._core.list_node(**self._timeout_args())
            rows = []
            for node in result.items:
                metadata = node.metadata
                status = node.status
                conditions = getattr(status, "conditions", None) or []
                ready = any(item.type == "Ready" and item.status == "True" for item in conditions)
                labels = getattr(metadata, "labels", None) or {}
                roles = sorted(key.split("/", 1)[-1] for key in labels if key.startswith("node-role.kubernetes.io/"))
                capacity = getattr(status, "capacity", None) or {}
                info = getattr(status, "node_info", None)
                rows.append(NodeOutput(
                    name=str(metadata.name), ready=ready, roles=roles,
                    kubelet_version=getattr(info, "kubelet_version", None),
                    os_image=getattr(info, "os_image", None),
                    capacity_cpu=capacity.get("cpu"), capacity_memory=capacity.get("memory"),
                ))
            return NodesOutput(items=rows)
        return self._call(read)

    def list_pods(self, namespace: str) -> PodsOutput:
        """Input: namespace. Output: pod phase, scheduling node and container states."""
        return self._call(lambda: PodsOutput(items=[self._pod(pod) for pod in self._core.list_namespaced_pod(
            namespace=namespace, **self._timeout_args()
        ).items]))

    def get_pod(self, namespace: str, pod_name: str) -> PodOutput:
        """Input: namespace and pod_name. Output: safe pod/container status details."""
        return self._call(lambda: self._pod(self._core.read_namespaced_pod(
            name=pod_name, namespace=namespace, **self._timeout_args()
        )))

    def get_pod_logs(self, namespace: str, pod_name: str, tail_lines: int = 100) -> PodLogsOutput:
        """Input: namespace, pod_name, and 1–1000 tail_lines. Output: at most 20k log chars."""
        if not 1 <= tail_lines <= 1000:
            raise KubernetesToolError("INVALID_TOOL_INPUT", "tail_lines must be between 1 and 1000.", 422)
        raw = self._call(lambda: self._core.read_namespaced_pod_log(
            name=pod_name, namespace=namespace, tail_lines=tail_lines, timestamps=True,
            **self._timeout_args()
        ))
        text = str(raw or "")
        return PodLogsOutput(namespace=namespace, pod_name=pod_name,
                             logs=text[:_MAX_LOG_CHARS], truncated=len(text) > _MAX_LOG_CHARS)

    def get_pod_events(self, namespace: str, pod_name: str) -> EventsOutput:
        """Input: namespace and pod_name. Output: events associated with that pod."""
        return self._events(namespace, f"involvedObject.name={pod_name},involvedObject.kind=Pod")

    def get_namespace_events(self, namespace: str) -> EventsOutput:
        """Input: namespace. Output: events in that namespace."""
        return self._events(namespace)

    def _events(self, namespace: str, field_selector: str | None = None) -> EventsOutput:
        def read() -> EventsOutput:
            result = self._core.list_namespaced_event(
                namespace=namespace, field_selector=field_selector, **self._timeout_args()
            )
            rows = [self._event(item) for item in result.items]
            rows.sort(key=lambda item: item.event_time.timestamp() if item.event_time else 0, reverse=True)
            return EventsOutput(items=rows[:200])
        return self._call(read)

    def get_deployment(self, namespace: str, deployment_name: str) -> DeploymentOutput:
        """Input: namespace and deployment_name. Output: desired and ready replica counts."""
        def read() -> DeploymentOutput:
            deployment = self._apps.read_namespaced_deployment(
                name=deployment_name, namespace=namespace, **self._timeout_args()
            )
            status = getattr(deployment, "status", None)
            desired = int(getattr(getattr(deployment, "spec", None), "replicas", 1) or 0)
            ready = int(getattr(status, "ready_replicas", 0) or 0)
            return DeploymentOutput(
                name=str(deployment.metadata.name), namespace=str(deployment.metadata.namespace),
                replicas=desired, ready_replicas=ready,
                updated_replicas=int(getattr(status, "updated_replicas", 0) or 0),
                available_replicas=int(getattr(status, "available_replicas", 0) or 0),
                unavailable_replicas=max(0, desired - int(getattr(status, "available_replicas", 0) or 0)),
            )
        return self._call(read)

    def list_deployments(self, namespace: str) -> DeploymentsOutput:
        """Input: namespace. Output: desired and ready replica counts for each deployment."""
        def read() -> DeploymentsOutput:
            result = self._apps.list_namespaced_deployment(
                namespace=namespace, **self._timeout_args()
            )
            rows = []
            for deployment in result.items:
                status = getattr(deployment, "status", None)
                desired = int(getattr(getattr(deployment, "spec", None), "replicas", 1) or 0)
                available = int(getattr(status, "available_replicas", 0) or 0)
                rows.append(DeploymentOutput(
                    name=str(deployment.metadata.name), namespace=str(deployment.metadata.namespace),
                    replicas=desired, ready_replicas=int(getattr(status, "ready_replicas", 0) or 0),
                    updated_replicas=int(getattr(status, "updated_replicas", 0) or 0),
                    available_replicas=available, unavailable_replicas=max(0, desired - available),
                ))
            return DeploymentsOutput(items=rows)
        return self._call(read)

    def list_all_pods(self) -> PodsOutput:
        """Dashboard helper (not an agent tool): every pod in one API call."""
        return self._call(lambda: PodsOutput(items=[
            self._pod(pod) for pod in self._core.list_pod_for_all_namespaces(**self._timeout_args()).items
        ]))

    def get_unhealthy_pods(self) -> PodsOutput:
        """Input: none. Output: failed/pending/unknown or not-ready pods across namespaces."""
        def read() -> PodsOutput:
            result = self._core.list_pod_for_all_namespaces(**self._timeout_args())
            unhealthy = []
            for pod in result.items:
                status = getattr(pod, "status", None)
                phase = getattr(status, "phase", None)
                containers = getattr(status, "container_statuses", None) or []
                waiting_reasons = {
                    getattr(getattr(item, "state", None), "waiting", None).reason
                    for item in containers
                    if getattr(getattr(item, "state", None), "waiting", None) is not None
                }
                terminated_badly = any(
                    getattr(getattr(getattr(item, "state", None), "terminated", None), "exit_code", 0) not in (None, 0)
                    for item in containers
                )
                not_ready = any(not bool(getattr(item, "ready", False)) for item in containers)
                if phase in {"Failed", "Pending", "Unknown"} or waiting_reasons.intersection(_UNHEALTHY_WAIT_REASONS) or terminated_badly or (phase == "Running" and not_ready):
                    unhealthy.append(self._pod(pod))
            return PodsOutput(items=unhealthy)
        return self._call(read)

    def get_recent_cluster_events(self, limit: int = 100) -> EventsOutput:
        """Input: limit (1–200). Output: newest cluster events across namespaces."""
        if not 1 <= limit <= 200:
            raise KubernetesToolError("INVALID_TOOL_INPUT", "limit must be between 1 and 200.", 422)
        def read() -> EventsOutput:
            result = self._core.list_event_for_all_namespaces(**self._timeout_args())
            rows = [self._event(item) for item in result.items]
            rows.sort(key=lambda item: item.event_time.timestamp() if item.event_time else 0, reverse=True)
            return EventsOutput(items=rows[:limit])
        return self._call(read)
