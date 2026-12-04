"""Cluster management API endpoints."""

from typing import List
from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.models.cluster import Cluster
from app.schemas.cluster import ClusterRead
from app.schemas.cluster_connection import ClusterConnectRequest, ClusterConnectResponse
from app.core.exceptions import OpsFusionException
from app.kubernetes.session import active_cluster
from app.kubernetes.tools import KubernetesToolError
from app.schemas.kubernetes_dashboard import ClusterOverviewOutput, WorkloadsDashboardOutput
from app.services.audit import record_audit
from app.services.clusters import upsert_connected_cluster
from app.services.kubernetes_dashboard import get_cluster_overview, get_workloads

router = APIRouter()
connect_router = APIRouter()


@connect_router.post(
    "/connect",
    response_model=ClusterConnectResponse,
    summary="Validate Kubernetes kubeconfig",
)
async def connect_cluster(payload: ClusterConnectRequest, db: AsyncSession = Depends(get_db)) -> ClusterConnectResponse:
    """FR-1: validate an in-memory kubeconfig. It is never logged, persisted or returned."""
    if len(payload.kubeconfig.encode("utf-8")) > 1_000_000:
        raise OpsFusionException("Kubeconfig exceeds the 1 MB limit.", "KUBECONFIG_TOO_LARGE", 413)
    try:
        metadata = await run_in_threadpool(active_cluster.connect, payload.kubeconfig, payload.name)
    except KubernetesToolError as exc:
        await record_audit(
            db, actor="operator", actor_type="operator", action="cluster.connect",
            resource=f"cluster/{payload.name or 'unnamed'}",
            result="denied" if exc.status_code in (401, 403) else "error",
            details=f"Connection rejected ({exc.code}).", metadata={"error_code": exc.code},
        )
        raise OpsFusionException(str(exc), exc.code, exc.status_code) from None

    cluster_id = await upsert_connected_cluster(db, metadata)
    if cluster_id:
        active_cluster.set_cluster_id(cluster_id)
        metadata = metadata.model_copy(update={"id": cluster_id})
    await record_audit(
        db, actor="operator", actor_type="operator", action="cluster.connect",
        resource=f"cluster/{metadata.name}", result="success", cluster_id=cluster_id,
        details=f"Connected to {metadata.name} ({metadata.version}), {metadata.node_count} nodes.",
        metadata={"version": metadata.version, "node_count": metadata.node_count,
                  "namespace_count": metadata.namespace_count},
    )
    return metadata


@connect_router.get("/current", response_model=ClusterConnectResponse, summary="Current cluster connection")
async def get_current_cluster() -> ClusterConnectResponse:
    try:
        return await run_in_threadpool(active_cluster.current)
    except KubernetesToolError as exc:
        raise OpsFusionException(str(exc), exc.code, exc.status_code) from None


@connect_router.get("/overview", response_model=ClusterOverviewOutput, summary="Live cluster overview")
async def get_overview() -> ClusterOverviewOutput:
    try:
        return await run_in_threadpool(
            active_cluster.read,
            lambda tools, name: get_cluster_overview(tools, name),
        )
    except KubernetesToolError as exc:
        raise OpsFusionException(str(exc), exc.code, exc.status_code) from None


@connect_router.get("/workloads", response_model=WorkloadsDashboardOutput, summary="Live Kubernetes workloads")
async def get_live_workloads() -> WorkloadsDashboardOutput:
    try:
        return await run_in_threadpool(active_cluster.read, lambda tools, _name: get_workloads(tools))
    except KubernetesToolError as exc:
        raise OpsFusionException(str(exc), exc.code, exc.status_code) from None


@router.get(
    "",
    response_model=List[ClusterRead],
    summary="List Registered Clusters",
    description="Retrieve all registered Kubernetes cluster contexts.",
)
@router.get("/", response_model=List[ClusterRead], include_in_schema=False)
async def list_clusters(db: AsyncSession = Depends(get_db)) -> List[ClusterRead]:
    """Retrieve list of clusters."""
    try:
        stmt = select(Cluster).where(Cluster.is_active == True)
        result = await db.execute(stmt)
        return list(result.scalars().all())
    except Exception:
        return []
