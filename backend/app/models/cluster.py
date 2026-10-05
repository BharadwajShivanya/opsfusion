"""Cluster database entity."""

from typing import List, Optional
from sqlalchemy import Boolean, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.base import TimestampMixin


class Cluster(Base, TimestampMixin):
    """Registered Kubernetes Cluster."""

    __tablename__ = "clusters"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(32), default="kind", nullable=False)
    version: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="connected", nullable=False)
    endpoint: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)
    auth_type: Mapped[str] = mapped_column(String(32), default="kubeconfig", nullable=False)
    encrypted_kubeconfig: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    node_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pod_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Relationships
    incidents: Mapped[List["Incident"]] = relationship(
        "Incident", back_populates="cluster", cascade="all, delete-orphan"
    )
    actions: Mapped[List["Action"]] = relationship(
        "Action", back_populates="cluster", cascade="all, delete-orphan"
    )
