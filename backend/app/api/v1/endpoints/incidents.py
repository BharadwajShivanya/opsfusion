"""Incident triage API endpoints."""

from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.models.incident import Incident
from app.core.exceptions import EntityNotFoundException
from app.schemas.incident import IncidentRead

router = APIRouter()


@router.get(
    "",
    response_model=List[IncidentRead],
    summary="List Incidents",
    description="Retrieve all detected Kubernetes incidents filterable by status.",
)
@router.get("/", response_model=List[IncidentRead], include_in_schema=False)
async def list_incidents(
    status: Optional[str] = Query(None, description="Filter by status: open, investigating, resolved"),
    db: AsyncSession = Depends(get_db),
) -> List[IncidentRead]:
    """Retrieve list of incidents."""
    try:
        stmt = select(Incident)
        if status:
            stmt = stmt.where(Incident.status == status)
        stmt = stmt.order_by(Incident.detected_at.desc())
        result = await db.execute(stmt)
        return list(result.scalars().all())
    except Exception:
        return []


@router.get("/{incident_id}", response_model=IncidentRead, summary="Get one incident")
async def get_incident(incident_id: str, db: AsyncSession = Depends(get_db)) -> IncidentRead:
    incident = await db.get(Incident, incident_id)
    if incident is None:
        raise EntityNotFoundException("Incident", incident_id)
    return incident
