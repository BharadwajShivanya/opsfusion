"""Remediation Action database entity."""

import datetime
from typing import Optional
from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.base import TimestampMixin


class Action(Base, TimestampMixin):
    """Supervised Remediation Action on Cluster."""

    __tablename__ = "actions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    cluster_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("clusters.id", ondelete="CASCADE"), index=True, nullable=False
    )
    incident_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(256), nullable=False)
    action_type: Mapped[str] = mapped_column(String(64), nullable=False)
    target_resource: Mapped[str] = mapped_column(String(256), nullable=False)
    namespace: Mapped[str] = mapped_column(String(64), nullable=False)
    requested_by: Mapped[str] = mapped_column(String(128), nullable=False)
    approved_by: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    approved_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(32), default="pending_approval", index=True, nullable=False
    )
    verification_status: Mapped[str] = mapped_column(
        String(32), default="pending", nullable=False
    )
    details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    dry_run_diff: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Relationships
    cluster: Mapped["Cluster"] = relationship("Cluster", back_populates="actions")
    incident: Mapped[Optional["Incident"]] = relationship("Incident", back_populates="actions")
