"""Audit log API endpoints."""

from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.models.audit import AuditLog
from app.schemas.audit import AuditLogRead

router = APIRouter()


@router.get(
    "",
    response_model=List[AuditLogRead],
    summary="List Audit Log Entries",
    description="Retrieve immutable audit log records filterable by actor or cluster.",
)
@router.get("/", response_model=List[AuditLogRead], include_in_schema=False)
async def list_audit_logs(
    actor: Optional[str] = Query(None, description="Filter by actor identity or type"),
    cluster_id: Optional[str] = Query(None, description="Filter by target cluster"),
    limit: int = Query(50, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> List[AuditLogRead]:
    """Retrieve audit log entries."""
    try:
        stmt = select(AuditLog)
        if actor:
            stmt = stmt.where(AuditLog.actor.ilike(f"%{actor}%"))
        if cluster_id:
            stmt = stmt.where(AuditLog.cluster_id == cluster_id)
        stmt = stmt.order_by(AuditLog.timestamp.desc()).limit(limit)
        result = await db.execute(stmt)
        return list(result.scalars().all())
    except Exception:
        return []
