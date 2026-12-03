"""Background ingestion entry point and startup recovery."""

import asyncio
import logging
import uuid
from pathlib import Path

from docite_ai.config import AI_CONFIG
from docite_ai.pipeline import delete_document_vectors, list_document_vector_ids
from docite_ai.pipeline import ingest_document as run_ingestion
from sqlalchemy import delete, or_, select

from app.db.session import AsyncSessionLocal
from app.models.chunk import Chunk
from app.models.document import Document
from app.models.organization import Tenant
from app.repositories.documents import release_quota, remove_document_data

logger = logging.getLogger(__name__)
_ingestion_lock = asyncio.Semaphore(1)

FAILED_MESSAGE = "Không thể xử lý tệp PDF này. Vui lòng kiểm tra tệp và tải lên lại."
NO_TEXT_MESSAGE = "Tệp PDF không có văn bản để trích xuất (có thể là ảnh scan)."
INTERRUPTED_MESSAGE = "Quá trình xử lý bị gián đoạn do máy chủ khởi động lại. Vui lòng tải lên lại."


async def _fail(document_id: uuid.UUID, tenant_id: uuid.UUID, message: str) -> None:
    """Mark a processing document failed, release its quota and drop its partial data."""
    async with AsyncSessionLocal() as session:
        document = await session.scalar(
            select(Document)
            .where(Document.id == document_id, Document.tenant_id == tenant_id)
            .with_for_update()
        )
        if document is None or document.status != "processing":
            return
        document.status = "failed"
        document.error_message = message
        await release_quota(session, document)
        await session.commit()
    await remove_document_data(document)


async def ingest_document(
    document_id: uuid.UUID,
    tenant_id: uuid.UUID,
    filename: str,
    file_bytes: bytes,
    doc_type: str | None = None,
) -> None:
    async with _ingestion_lock:
        try:
            chunks, page_count, applied = await run_ingestion(
                str(document_id), str(tenant_id), filename, file_bytes, doc_type
            )
            if not chunks:
                await _fail(document_id, tenant_id, NO_TEXT_MESSAGE)
                return
            async with AsyncSessionLocal() as session:
                document = await session.scalar(
                    select(Document)
                    .where(Document.id == document_id, Document.tenant_id == tenant_id)
                    .with_for_update()
                )
                if document is None:
                    return
                # Chunk rows and the ready status commit together: a document is never
                # ready without its text, and a failed one never keeps chunk rows.
                session.add_all(
                    Chunk(
                        tenant_id=tenant_id,
                        document_id=document_id,
                        chunk_index=chunk.chunk_index,
                        page_number=chunk.page_number,
                        content=chunk.text,
                        section_path=chunk.section_path or None,
                    )
                    for chunk in chunks
                )
                document.status = "ready"
                document.chunk_count = len(chunks)
                document.chunker_version = AI_CONFIG.chunker_version
                document.chunk_method = applied
                document.page_count = page_count
                await session.commit()
        except Exception:
            logger.exception("Ingestion failed for document %s", document_id)
            await _fail(document_id, tenant_id, FAILED_MESSAGE)


async def reingest_document(document_id: uuid.UUID, tenant_id: uuid.UUID) -> bool:
    """Re-chunk and re-embed one ready document in place.

    On failure the document stays ready with its old chunk rows and chunker_version, so a
    later run selects it again. Its vectors are deleted first, so it is unsearchable until
    a run succeeds.
    """
    async with _ingestion_lock:
        try:
            async with AsyncSessionLocal() as session:
                document = await session.scalar(
                    select(Document).where(
                        Document.id == document_id,
                        Document.tenant_id == tenant_id,
                        Document.status == "ready",
                    )
                )
                if document is None:
                    return False
                # Current means an earlier queued run already chunked the current type: a
                # burst of type changes costs at most two runs.
                if document.chunker_version == AI_CONFIG.chunker_version:
                    return True
                storage_path, filename, doc_type = (
                    document.storage_path,
                    document.filename,
                    document.doc_type,
                )
            file_bytes = await asyncio.to_thread(Path(storage_path).read_bytes)
            await delete_document_vectors(str(document_id), str(tenant_id))
            chunks, page_count, applied = await run_ingestion(
                str(document_id), str(tenant_id), filename, file_bytes, doc_type
            )
            if not chunks:
                raise ValueError("re-ingestion produced no chunks")
            async with AsyncSessionLocal() as session:
                document = await session.scalar(
                    select(Document)
                    .where(Document.id == document_id, Document.tenant_id == tenant_id)
                    .with_for_update()
                )
                if document is None or document.status != "ready":
                    # Deleted while re-ingesting: drop the vectors just written.
                    await delete_document_vectors(str(document_id), str(tenant_id))
                    return False
                await session.execute(
                    delete(Chunk).where(
                        Chunk.document_id == document_id, Chunk.tenant_id == tenant_id
                    )
                )
                session.add_all(
                    Chunk(
                        tenant_id=tenant_id,
                        document_id=document_id,
                        chunk_index=chunk.chunk_index,
                        page_number=chunk.page_number,
                        content=chunk.text,
                        section_path=chunk.section_path or None,
                    )
                    for chunk in chunks
                )
                document.chunk_count = len(chunks)
                document.page_count = page_count
                document.chunk_method = applied
                # A type change during this run left the result stale: stay outdated so a
                # lost follow-up run (failure, restart) is retried.
                if document.doc_type == doc_type:
                    document.chunker_version = AI_CONFIG.chunker_version
                await session.commit()
            return True
        except Exception:
            logger.exception("Re-ingestion failed for document %s", document_id)
            return False


async def reingest_outdated(
    dry_run: bool = False, tenant_id: uuid.UUID | None = None
) -> tuple[int, int]:
    """Re-ingest ready documents from an older chunker; return (selected, succeeded).

    System-level selection over all tenants unless tenant_id is given; each document is
    re-ingested within its own tenant. Run with the API stopped (single Chroma writer).
    """
    query = (
        select(Document.id, Document.tenant_id)
        .where(
            Document.status == "ready",
            or_(
                Document.chunker_version.is_(None),
                Document.chunker_version < AI_CONFIG.chunker_version,
            ),
        )
        .order_by(Document.created_at)
    )
    if tenant_id is not None:
        query = query.where(Document.tenant_id == tenant_id)
    async with AsyncSessionLocal() as session:
        outdated = (await session.execute(query)).all()
    if dry_run:
        return len(outdated), 0
    succeeded = 0
    for document_id, document_tenant_id in outdated:
        succeeded += await reingest_document(document_id, document_tenant_id)
    return len(outdated), succeeded


async def recover_interrupted_documents() -> int:
    """Fail documents left in processing by a previous process; BackgroundTasks do not survive
    a restart. System-level sweep over all tenants, each document cleaned in its own tenant."""
    async with AsyncSessionLocal() as session:
        stuck = (
            await session.execute(
                select(Document.id, Document.tenant_id).where(Document.status == "processing")
            )
        ).all()
    for document_id, tenant_id in stuck:
        await _fail(document_id, tenant_id, INTERRUPTED_MESSAGE)
    return len(stuck)


async def sweep_orphan_vectors() -> int:
    """Delete Chroma vectors whose document is not ready in PostgreSQL (failed, deleted or
    left by an interrupted delete). System-level sweep over all tenants; each Chroma call is
    scoped to one tenant. Failures are logged and never block startup."""
    removed = 0
    try:
        async with AsyncSessionLocal() as session:
            tenant_ids = list(await session.scalars(select(Tenant.id)))
    except Exception:
        logger.exception("Orphan vector sweep could not list tenants")
        return 0
    for tenant_id in tenant_ids:
        try:
            async with AsyncSessionLocal() as session:
                ready = {
                    str(document_id)
                    for document_id in await session.scalars(
                        select(Document.id).where(
                            Document.tenant_id == tenant_id, Document.status == "ready"
                        )
                    )
                }
            for document_id in await list_document_vector_ids(str(tenant_id)) - ready:
                await delete_document_vectors(document_id, str(tenant_id))
                removed += 1
        except Exception:
            logger.exception("Orphan vector sweep failed for tenant %s", tenant_id)
    return removed
