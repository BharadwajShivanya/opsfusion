"""Short-lived in-memory handle for the currently connected cluster.

Concurrency model
-----------------
* A short ``RLock`` only guards swapping/reading the current handle.
* Every request takes a *lease* on the handle it started with, so a long
  investigation (up to 8 LLM rounds) no longer blocks the Overview/Workloads
  pages. If the operator reconnects meanwhile, the old client is closed only
  after the last lease is released.
* Mutations (remediations) are additionally serialized through their own lock
  so two approved actions never race each other.
"""

from __future__ import annotations

from threading import Lock, RLock
from typing import Callable, TypeVar

from app.kubernetes.connection import cluster_name_from_kubeconfig, create_api_client_from_kubeconfig
from app.kubernetes.remediation import KubernetesRemediationService
from app.kubernetes.tools import KubernetesReadOnlyTools, KubernetesToolError
from app.schemas.cluster_connection import ClusterConnectResponse

_T = TypeVar("_T")


def _build_remediation(kubeconfig: str) -> KubernetesRemediationService:
    """Factory kept at module level so tests can replace it."""
    return KubernetesRemediationService(create_api_client_from_kubeconfig(kubeconfig))


class _ClusterHandle:
    """One connected cluster: read-only tools, narrow remediation service, metadata."""

    def __init__(
        self,
        tools: KubernetesReadOnlyTools,
        remediation: KubernetesRemediationService,
        metadata: ClusterConnectResponse,
    ) -> None:
        self.tools = tools
        self.remediation = remediation
        self.metadata = metadata
        self.cluster_id: str | None = None
        self.leases = 0
        self.retired = False

    def close(self) -> None:
        for resource in (self.tools, self.remediation):
            try:
                resource.close()
            except Exception:  # pragma: no cover - closing must never raise
                pass


class ActiveClusterSession:
    """Keep only API clients in memory; never persist or return kubeconfig text."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._mutation_lock = Lock()
        self._handle: _ClusterHandle | None = None

    # ------------------------------------------------------------------ helpers
    def _acquire(self, message: str) -> _ClusterHandle:
        with self._lock:
            handle = self._handle
            if handle is None:
                raise KubernetesToolError("NO_CLUSTER_CONNECTED", message, 409)
            handle.leases += 1
            return handle

    def _release(self, handle: _ClusterHandle) -> None:
        with self._lock:
            handle.leases -= 1
            should_close = handle.retired and handle.leases == 0
        if should_close:
            handle.close()

    def _retire(self, handle: _ClusterHandle | None) -> None:
        if handle is None:
            return
        with self._lock:
            handle.retired = True
            should_close = handle.leases == 0
        if should_close:
            handle.close()

    # --------------------------------------------------------------- lifecycle
    def connect(self, kubeconfig: str, name: str | None = None) -> ClusterConnectResponse:
        tools = KubernetesReadOnlyTools(kubeconfig)
        try:
            info = tools.get_cluster_info()
            remediation = _build_remediation(kubeconfig)
        except Exception:
            tools.close()
            raise
        metadata = ClusterConnectResponse(
            name=(name or cluster_name_from_kubeconfig(kubeconfig) or info.name).strip(),
            status="connected",
            version=info.version,
            node_count=info.node_count,
            namespace_count=info.namespace_count,
        )
        handle = _ClusterHandle(tools, remediation, metadata)
        with self._lock:
            previous, self._handle = self._handle, handle
        self._retire(previous)
        return metadata

    def set_cluster_id(self, cluster_id: str) -> None:
        """Attach the database id of the cluster row (set by the connect endpoint)."""
        with self._lock:
            if self._handle is not None:
                self._handle.cluster_id = cluster_id
                self._handle.metadata = self._handle.metadata.model_copy(update={"id": cluster_id})

    @property
    def cluster_id(self) -> str | None:
        with self._lock:
            return self._handle.cluster_id if self._handle else None

    def current(self) -> ClusterConnectResponse:
        handle = self._acquire("Connect a Kubernetes cluster to load live data.")
        try:
            info = handle.tools.get_cluster_info()
            metadata = handle.metadata.model_copy(update={
                "version": info.version,
                "node_count": info.node_count,
                "namespace_count": info.namespace_count,
            })
            with self._lock:
                if self._handle is handle:
                    handle.metadata = metadata
            return metadata
        finally:
            self._release(handle)

    # ---------------------------------------------------------------- requests
    def read(self, operation: Callable[[KubernetesReadOnlyTools, str], _T]) -> _T:
        """Run a read-only operation without holding the global lock."""
        handle = self._acquire("Connect a Kubernetes cluster to load live data.")
        try:
            return operation(handle.tools, handle.metadata.name)
        finally:
            self._release(handle)

    def remediate(self, operation: Callable[[KubernetesRemediationService, str], _T]) -> _T:
        """Execute a caller-selected, fixed remediation through its narrow service."""
        handle = self._acquire("Connect a Kubernetes cluster to run an approved action.")
        try:
            with self._mutation_lock:
                return operation(handle.remediation, handle.metadata.name)
        finally:
            self._release(handle)

    def close(self) -> None:
        with self._lock:
            previous, self._handle = self._handle, None
        self._retire(previous)


active_cluster = ActiveClusterSession()
