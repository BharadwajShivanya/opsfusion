"""Recommendations API endpoints."""

from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.models.recommendation import Recommendation
from app.schemas.recommendation import RecommendationRead

router = APIRouter()


@router.get(
    "",
    response_model=List[RecommendationRead],
    summary="List Recommendations",
    description="Retrieve all AI remediation recommendations.",
)
@router.get("/", response_model=List[RecommendationRead], include_in_schema=False)
async def list_recommendations(
    status: Optional[str] = Query(None, description="Filter by status: pending, approved, dismissed"),
    db: AsyncSession = Depends(get_db),
) -> List[RecommendationRead]:
    """Retrieve list of recommendations."""
    try:
        stmt = select(Recommendation)
        if status:
            stmt = stmt.where(Recommendation.status == status)
        stmt = stmt.order_by(Recommendation.created_at.desc())
        result = await db.execute(stmt)
        return list(result.scalars().all())
    except Exception:
        return []
