"""Audit Log database entity (FR-5.1).

The audit trail is append-only: rows are inserted, never updated or deleted.
A remediation therefore produces two rows sharing one ``correlation_id`` inside
``extra_metadata``: a ``pending`` row written *before* any cluster call, and a
final row (``success`` / ``failed`` / ``denied`` / ``error``).
"""

import datetime
from typing import Optional

from sqlalchemy import DateTime, String, Text, event
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AuditLogImmutableError(RuntimeError):
    """Raised when code tries to modify or delete an audit record."""


class AuditLog(Base):
    """Immutable Audit Log Record."""

    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    timestamp: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.datetime.now(datetime.timezone.utc),
        index=True,
        nullable=False,
    )
    cluster_id: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    actor: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    actor_type: Mapped[str] = mapped_column(String(32), default="system", nullable=False)
    action: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    resource: Mapped[str] = mapped_column(String(256), nullable=False)
    result: Mapped[str] = mapped_column(String(32), default="success", nullable=False)
    details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    extra_metadata: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


@event.listens_for(AuditLog, "before_update")
def _block_update(*_args) -> None:
    raise AuditLogImmutableError("Audit log entries are append-only and cannot be updated.")


@event.listens_for(AuditLog, "before_delete")
def _block_delete(*_args) -> None:
    raise AuditLogImmutableError("Audit log entries are append-only and cannot be deleted.")
