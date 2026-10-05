"""Short-lived in-memory handle for the currently connected cluster."""

from threading import RLock
from typing import Callable, TypeVar

from app.kubernetes.tools import KubernetesReadOnlyTools, KubernetesToolError
from app.kubernetes.connection import create_api_client_from_kubeconfig
from app.kubernetes.remediation import KubernetesRemediationService
from app.schemas.cluster_connection import ClusterConnectResponse

_T = TypeVar("_T")


class ActiveClusterSession:
    """Keep only an API client in memory; never persist or return kubeconfig text."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._tools: KubernetesReadOnlyTools | None = None
        self._metadata: ClusterConnectResponse | None = None
        self._remediation: KubernetesRemediationService | None = None

    def connect(self, kubeconfig: str, name: str | None = None) -> ClusterConnectResponse:
        tools = KubernetesReadOnlyTools(kubeconfig)
        try:
            info = tools.get_cluster_info()
        except Exception:
            tools.close()
            raise
        try:
            remediation = KubernetesRemediationService(create_api_client_from_kubeconfig(kubeconfig))
        except Exception:
            tools.close()
            raise
        metadata = ClusterConnectResponse(
            name=(name or info.name).strip(),
            status="connected",
            version=info.version,
            node_count=info.node_count,
            namespace_count=info.namespace_count,
        )
        with self._lock:
            previous = self._tools
            previous_remediation = self._remediation
            self._tools = tools
            self._remediation = remediation
            self._metadata = metadata
            if previous is not None:
                previous.close()
            if previous_remediation is not None:
                previous_remediation.close()
        return metadata

    def current(self) -> ClusterConnectResponse:
        with self._lock:
            if self._metadata is None or self._tools is None:
                raise KubernetesToolError("NO_CLUSTER_CONNECTED", "Connect a Kubernetes cluster to load live data.", 409)
            info = self._tools.get_cluster_info()
            self._metadata = ClusterConnectResponse(
                name=self._metadata.name,
                status="connected",
                version=info.version,
                node_count=info.node_count,
                namespace_count=info.namespace_count,
            )
            return self._metadata

    def read(self, operation: Callable[[KubernetesReadOnlyTools, str], _T]) -> _T:
        # Keep reconnect/close from racing a request using the current ApiClient.
        with self._lock:
            if self._tools is None or self._metadata is None:
                raise KubernetesToolError("NO_CLUSTER_CONNECTED", "Connect a Kubernetes cluster to load live data.", 409)
            return operation(self._tools, self._metadata.name)

    def remediate(self, operation: Callable[[KubernetesRemediationService, str], _T]) -> _T:
        """Execute a caller-selected, fixed remediation through its narrow service."""
        with self._lock:
            if self._remediation is None or self._metadata is None:
                raise KubernetesToolError("NO_CLUSTER_CONNECTED", "Connect a Kubernetes cluster to run an approved action.", 409)
            return operation(self._remediation, self._metadata.name)

    def close(self) -> None:
        with self._lock:
            if self._tools is not None:
                self._tools.close()
            if self._remediation is not None:
                self._remediation.close()
            self._tools = None
            self._remediation = None
            self._metadata = None


active_cluster = ActiveClusterSession()
