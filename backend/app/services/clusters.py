"""Persist non-sensitive cluster metadata (never the kubeconfig - DC-4)."""

from __future__ import annotations

import uuid

from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.models.cluster import Cluster
from app.schemas.cluster_connection import ClusterConnectResponse


async def upsert_connected_cluster(db: AsyncSession, metadata: ClusterConnectResponse) -> str | None:
    """Create or refresh the cluster row and mark it as the only active one.

    Returns the cluster id, or None when the database is unavailable (the live
    session still works; only history features are affected).
    """
    try:
        existing = (await db.execute(select(Cluster).where(Cluster.name == metadata.name))).scalar_one_or_none()
        await db.execute(update(Cluster).where(Cluster.name != metadata.name).values(is_active=False, status="disconnected"))
        if existing is None:
            existing = Cluster(
                id=str(uuid.uuid4()),
                name=metadata.name,
                provider="kubernetes",
                auth_type="kubeconfig",
                encrypted_kubeconfig=None,  # credentials live in memory only
            )
            db.add(existing)
        existing.version = metadata.version
        existing.status = "connected"
        existing.node_count = metadata.node_count
        existing.is_active = True
        await db.commit()
        return existing.id
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning(f"Could not persist cluster metadata: {type(exc).__name__}")
        return None
