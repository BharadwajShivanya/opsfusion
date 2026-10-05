"""Recommendation database entity."""

from typing import Optional
from sqlalchemy import Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.base import TimestampMixin


class Recommendation(Base, TimestampMixin):
    """AI Remediation Proposal."""

    __tablename__ = "recommendations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    incident_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("incidents.id", ondelete="SET NULL"), index=True, nullable=True
    )
    cluster_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    issue: Mapped[str] = mapped_column(String(256), nullable=False)
    root_cause: Mapped[str] = mapped_column(Text, nullable=False)
    recommendation: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[float] = mapped_column(Float, default=0.85, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), default="low", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True, nullable=False)
    target_resource: Mapped[str] = mapped_column(String(256), nullable=False)
    namespace: Mapped[str] = mapped_column(String(64), nullable=False)
    action_type: Mapped[str] = mapped_column(String(64), default="restart_deployment", nullable=False)

    # Relationships
    incident: Mapped[Optional["Incident"]] = relationship(
        "Incident", back_populates="recommendations"
    )
