"""Incident database entity."""

import datetime
from typing import List, Optional
from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.base import TimestampMixin


class Incident(Base, TimestampMixin):
    """Detected Kubernetes Anomaly / Incident."""

    __tablename__ = "incidents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    cluster_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("clusters.id", ondelete="CASCADE"), index=True, nullable=False
    )
    severity: Mapped[str] = mapped_column(String(16), default="warning", index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", index=True, nullable=False)
    issue: Mapped[str] = mapped_column(String(256), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(32), default="pod", nullable=False)
    resource_name: Mapped[str] = mapped_column(String(256), index=True, nullable=False)
    namespace: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    detected_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.datetime.now(datetime.timezone.utc),
        nullable=False,
    )
    root_cause_analysis: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recommended_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Relationships
    cluster: Mapped["Cluster"] = relationship("Cluster", back_populates="incidents")
    recommendations: Mapped[List["Recommendation"]] = relationship(
        "Recommendation", back_populates="incident", cascade="all, delete-orphan"
    )
    actions: Mapped[List["Action"]] = relationship(
        "Action", back_populates="incident", cascade="all, delete-orphan"
    )
