"""Append-only audit trail helpers (FR-5.1)."""

from __future__ import annotations

import json
import uuid
from typing import Any, Literal

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.models.audit import AuditLog

AuditResult = Literal["pending", "success", "failed", "denied", "error"]


async def record_audit(
    db: AsyncSession,
    *,
    actor: str,
    action: str,
    resource: str,
    result: AuditResult,
    details: str | None = None,
    cluster_id: str | None = None,
    actor_type: Literal["operator", "system"] = "system",
    metadata: dict[str, Any] | None = None,
    required: bool = False,
) -> AuditLog | None:
    """Insert one immutable audit row and commit it.

    ``required=True`` re-raises database errors (used before a cluster mutation,
    so nothing is changed unless the approval is on record). Otherwise failures
    are logged and swallowed so read paths keep working without a database.
    """
    entry = AuditLog(
        id=str(uuid.uuid4()),
        cluster_id=cluster_id,
        actor=actor[:128],
        actor_type=actor_type,
        action=action[:128],
        resource=resource[:256],
        result=result,
        details=details,
        extra_metadata=json.dumps(metadata or {}, default=str),
    )
    try:
        db.add(entry)
        await db.commit()
        return entry
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning(f"Could not write audit record {action}: {type(exc).__name__}")
        if required:
            raise
        return None
