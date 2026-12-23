"""Repository queries must carry an explicit tenant scope."""

import logging
import uuid
from pathlib import Path

from docite_ai.pipeline import delete_document_vectors
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document
from app.models.message import Message
from app.models.organization import Tenant

logger = logging.getLogger(__name__)


async def list_documents(session: AsyncSession, tenant_id: uuid.UUID) -> list[Document]:
    """List documents for one tenant; no unscoped variant is exposed."""
    result = await session.scalars(
        select(Document).where(Document.tenant_id == tenant_id).order_by(Document.created_at.desc())
    )
    return list(result)


async def list_ready_document_ids(session: AsyncSession, tenant_id: uuid.UUID) -> list[str]:
    """IDs of the tenant's ready documents: the only ones retrieval may search."""
    result = await session.scalars(
        select(Document.id).where(Document.tenant_id == tenant_id, Document.status == "ready")
    )
    return [str(document_id) for document_id in result]


async def lock_existing_document_ids(
    session: AsyncSession, tenant_id: uuid.UUID, document_ids: list[str]
) -> set[str]:
    """Those of document_ids that still exist, locked against deletion until the caller commits."""
    result = await session.scalars(
        select(Document.id)
        .where(
            Document.tenant_id == tenant_id,
            Document.id.in_([uuid.UUID(document_id) for document_id in document_ids]),
        )
        .with_for_update(read=True)
    )
    return {str(document_id) for document_id in result}


async def redact_document_citations(
    session: AsyncSession, tenant_id: uuid.UUID, document_id: uuid.UUID
) -> int:
    """Replace the document's citation snapshots in the tenant's messages. The caller commits."""
    # shortcut: no GIN index on messages.sources;
    # add one if tenant message volume makes delete slow.
    messages = await session.scalars(
        select(Message).where(
            Message.tenant_id == tenant_id,
            Message.sources.contains([{"document_id": str(document_id)}]),
        )
    )
    changed = 0
    for message in messages:
        message.sources = [
            {"deleted": True} if source.get("document_id") == str(document_id) else source
            for source in message.sources
        ]
        changed += 1
    return changed


async def release_quota(session: AsyncSession, document: Document) -> None:
    """Give the document's reservation back to its tenant. The caller commits.

    Call exactly once per document: when it fails, or when a non-failed document is deleted.
    """
    await session.execute(
        update(Tenant)
        .where(Tenant.id == document.tenant_id)
        .values(
            document_count=Tenant.document_count - 1,
            storage_used_bytes=Tenant.storage_used_bytes - document.size_bytes,
        )
    )


async def remove_document_data(document: Document) -> None:
    """Delete the document's vectors and stored PDF. Call only after the database commit.

    Best effort: a failure is logged and never undoes the committed database change.
    """
    try:
        await delete_document_vectors(str(document.id), str(document.tenant_id))
    except Exception:
        logger.exception("Failed to delete vectors for document %s", document.id)
    try:
        Path(document.storage_path).unlink(missing_ok=True)
    except OSError:
        logger.exception("Failed to delete file for document %s", document.id)
