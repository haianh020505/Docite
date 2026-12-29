"""Tenant-scoped document endpoints."""

import hashlib
import uuid
from pathlib import Path
from typing import Annotated, get_args

from docite_ai.types import DocType
from fastapi import APIRouter, BackgroundTasks, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, DbSession, TenantId
from app.core.config import settings
from app.models.chunk import Chunk
from app.models.document import Document
from app.models.organization import Tenant
from app.repositories.documents import (
    redact_document_citations,
    release_quota,
    remove_document_data,
)
from app.workers.ingest_document import ingest_document, reingest_document

router = APIRouter()
MAX_FILE_BYTES = 20 * 1024 * 1024
DOC_TYPES = get_args(DocType)


def _admin(current_user: CurrentUser) -> None:
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=403, detail="Chỉ quản trị viên mới thực hiện được thao tác này."
        )


def _check_doc_type(value: object) -> None:
    # None = detect automatically. A tuple, so an unhashable JSON value compares instead of raising.
    if value is not None and value not in DOC_TYPES:
        raise HTTPException(status_code=422, detail="Loại tài liệu không hợp lệ.")


def _payload(document: Document) -> dict[str, object]:
    return {
        "id": str(document.id),
        "filename": document.filename,
        "size_bytes": document.size_bytes,
        "status": document.status,
        "error_message": document.error_message,
        "page_count": document.page_count,
        "chunk_count": document.chunk_count,
        "doc_type": document.doc_type,
        "chunk_method": document.chunk_method,
        "created_at": document.created_at,
        "updated_at": document.updated_at,
    }


def _quota(tenant: Tenant) -> dict[str, int]:
    return {
        "document_count": tenant.document_count,
        "max_documents": tenant.max_documents,
        "storage_used_bytes": tenant.storage_used_bytes,
        "storage_quota_bytes": tenant.storage_quota_bytes,
        "max_file_bytes": MAX_FILE_BYTES,
    }


async def _get_document(
    session: AsyncSession, tenant_id: uuid.UUID, document_id: uuid.UUID
) -> Document:
    document = await session.scalar(
        select(Document).where(Document.id == document_id, Document.tenant_id == tenant_id)
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu.")
    return document


@router.get("")
async def list_documents(tenant_id: TenantId, session: DbSession) -> dict[str, object]:
    documents = await session.scalars(
        select(Document).where(Document.tenant_id == tenant_id).order_by(Document.created_at.desc())
    )
    tenant = await session.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tổ chức.")
    return {"items": [_payload(item) for item in documents], "quota": _quota(tenant)}


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
    doc_type: Annotated[str | None, Form()] = None,
) -> dict[str, object]:
    _admin(current_user)
    _check_doc_type(doc_type)
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=422, detail="Chỉ hỗ trợ tệp PDF.")
    size = file.size or 0
    if size == 0 or size > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="Tệp vượt quá giới hạn 20 MB.")
    content = await file.read()
    if not content.startswith(b"%PDF-"):
        # The extension is client-controlled; the PDF signature is the real type check.
        raise HTTPException(status_code=422, detail="Chỉ hỗ trợ tệp PDF.")
    tenant = await session.scalar(select(Tenant).where(Tenant.id == tenant_id).with_for_update())
    if tenant is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tổ chức.")
    if (
        tenant.document_count >= tenant.max_documents
        or tenant.storage_used_bytes + size > tenant.storage_quota_bytes
    ):
        raise HTTPException(status_code=413, detail="Quota tài liệu đã vượt giới hạn.")
    content_hash = hashlib.sha256(content).hexdigest()
    existing = await session.scalar(
        select(Document)
        .where(Document.tenant_id == tenant_id, Document.content_hash == content_hash)
        .with_for_update()
    )
    if existing is not None:
        if existing.status != "failed":
            raise HTTPException(status_code=409, detail="Tài liệu đã tồn tại.")
        # A failed upload already released its quota, file and vectors; replace its row.
        await session.delete(existing)
        await session.flush()
    document_id = uuid.uuid4()
    path = settings.upload_dir / str(tenant_id) / f"{document_id}.pdf"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    document = Document(
        id=document_id,
        tenant_id=tenant_id,
        uploaded_by=uuid.UUID(str(current_user["sub"])),
        filename=Path(file.filename).name,
        storage_path=str(path),
        size_bytes=size,
        content_hash=content_hash,
        doc_type=doc_type,
    )
    session.add(document)
    tenant.document_count += 1
    tenant.storage_used_bytes += size
    try:
        await session.commit()
    except Exception:
        # No row points at the file, so it would be an untracked orphan on disk.
        path.unlink(missing_ok=True)
        raise
    background_tasks.add_task(
        ingest_document, document_id, tenant_id, document.filename, content, doc_type
    )
    return _payload(document)


@router.get("/{document_id}")
async def get_document(
    document_id: uuid.UUID, tenant_id: TenantId, session: DbSession
) -> dict[str, object]:
    return _payload(await _get_document(session, tenant_id, document_id))


@router.get("/{document_id}/chunks")
async def list_document_chunks(
    document_id: uuid.UUID, tenant_id: TenantId, session: DbSession
) -> dict[str, object]:
    document = await _get_document(session, tenant_id, document_id)
    if document.status != "ready":
        raise HTTPException(status_code=409, detail="Tài liệu chưa sẵn sàng để đọc.")
    chunks = await session.scalars(
        select(Chunk)
        .where(Chunk.tenant_id == tenant_id, Chunk.document_id == document_id)
        .order_by(Chunk.chunk_index)
    )
    return {
        "items": [
            {
                "chunk_index": chunk.chunk_index,
                "page_number": chunk.page_number,
                "section_path": chunk.section_path,
                "content": chunk.content,
            }
            for chunk in chunks
        ]
    }


@router.get("/{document_id}/file")
async def get_document_file(
    document_id: uuid.UUID, tenant_id: TenantId, session: DbSession
) -> FileResponse:
    document = await _get_document(session, tenant_id, document_id)
    if not Path(document.storage_path).is_file():
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp PDF gốc.")
    return FileResponse(
        document.storage_path,
        media_type="application/pdf",
        filename=document.filename,
        content_disposition_type="inline",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.patch("/{document_id}")
async def change_document_type(
    document_id: uuid.UUID,
    data: dict[str, object],
    background_tasks: BackgroundTasks,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> dict[str, object]:
    _admin(current_user)
    doc_type = data.get("doc_type", "")  # a missing key is invalid, not "automatic"
    _check_doc_type(doc_type)
    document = await session.scalar(
        select(Document)
        .where(Document.id == document_id, Document.tenant_id == tenant_id)
        .with_for_update()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu.")
    if document.status != "ready":
        raise HTTPException(status_code=409, detail="Chỉ đổi được loại của tài liệu đã sẵn sàng.")
    if document.doc_type != doc_type:
        document.doc_type = doc_type
        # NULL marks the document outdated, so reingest_outdated retries a failed or
        # interrupted re-ingest. The task reads doc_type from the row when it runs.
        document.chunker_version = None
        await session.commit()
        await session.refresh(document)  # updated_at is set by the database on UPDATE
        background_tasks.add_task(reingest_document, document.id, tenant_id)
    return _payload(document)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: uuid.UUID,
    current_user: CurrentUser,
    tenant_id: TenantId,
    session: DbSession,
) -> None:
    _admin(current_user)
    document = await session.scalar(
        select(Document)
        .where(Document.id == document_id, Document.tenant_id == tenant_id)
        .with_for_update()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu.")
    if document.status == "processing":
        # The ingestion task would write vectors after this delete and leave them orphaned.
        raise HTTPException(
            status_code=409, detail="Tài liệu đang được xử lý, vui lòng thử lại sau."
        )
    # A failed document already released its quota when ingestion failed.
    if document.status != "failed":
        await release_quota(session, document)
    # Saved answers must not keep excerpts of a deleted document. Keep this after
    # release_quota: its tenant-row lock serializes concurrent deletes, so a message citing
    # both documents is never rewritten from a stale read.
    await redact_document_citations(session, tenant_id, document.id)
    await session.delete(document)  # chunks follow through ON DELETE CASCADE
    await session.commit()
    # Remove external data only after the row is gone, so a failed commit never loses the file.
    await remove_document_data(document)
