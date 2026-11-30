"""Ingestion stores chunks on success; failure and restart release quota exactly once."""

import uuid
from pathlib import Path

import httpx
import pytest
from docite_ai.config import AI_CONFIG
from docite_ai.types import PageChunk
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.v1 import documents as documents_api
from app.core.config import settings
from app.db.session import get_session
from app.main import app
from app.models.chunk import Chunk
from app.models.document import Document
from app.models.organization import Tenant
from app.repositories import documents as documents_repo
from app.workers import ingest_document as worker

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


@pytest.fixture
async def context(tmp_path, monkeypatch):
    engine = create_async_engine(settings.database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    tenant_ids = []
    deleted_vectors = []

    async def no_background_ingestion(*_args):
        return None

    async def record_vector_delete(document_id, tenant_id):
        deleted_vectors.append((document_id, tenant_id))

    monkeypatch.setattr(settings, "upload_dir", tmp_path)
    monkeypatch.setattr(documents_api, "ingest_document", no_background_ingestion)
    monkeypatch.setattr(documents_repo, "delete_document_vectors", record_vector_delete)
    # The worker opens its own sessions; bind them to this test's event loop and engine.
    monkeypatch.setattr(worker, "AsyncSessionLocal", factory)

    async def session_override():
        async with factory() as session:
            try:
                yield session
            except BaseException:
                await session.rollback()
                raise

    app.dependency_overrides[get_session] = session_override
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://testserver"
    ) as client:
        owner = await client.post(
            "/v1/auth/register",
            json={
                "tenant_name": "Ingestion lifecycle test",
                "email": f"{uuid.uuid4()}@ingest.test",
                "password": "password-123",
            },
        )
        assert owner.status_code == 201
        body = owner.json()
        tenant_ids.append(uuid.UUID(body["tenant"]["id"]))
        headers = {"Authorization": f"Bearer {body['access_token']}"}
        yield client, factory, headers, uuid.UUID(body["tenant"]["id"]), deleted_vectors
    app.dependency_overrides.pop(get_session, None)
    async with factory() as session:
        await session.execute(delete(Tenant).where(Tenant.id.in_(tenant_ids)))
        await session.commit()
    await engine.dispose()


async def upload(client, headers, content=None):
    content = content or b"%PDF-1.4 " + uuid.uuid4().bytes
    response = await client.post(
        "/v1/documents", headers=headers, files={"file": ("a.pdf", content, "application/pdf")}
    )
    assert response.status_code == 201, response.text
    return uuid.UUID(response.json()["id"])


async def load(factory, document_id):
    async with factory() as session:
        return await session.get(Document, document_id)


async def quota(client, headers):
    return (await client.get("/v1/documents", headers=headers)).json()["quota"]


async def run_worker(monkeypatch, document_id, tenant_id, result):
    async def fake_pipeline(*_args):
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(worker, "run_ingestion", fake_pipeline)
    await worker.ingest_document(document_id, tenant_id, "a.pdf", b"%PDF")


async def test_success_stores_chunk_rows_with_ready_status(context, monkeypatch):
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    paths = ["Mục 1", "Mục 2", ""]
    chunks = [
        PageChunk(f"text {i}", str(document_id), "a.pdf", i + 1, i, section_path=paths[i])
        for i in range(3)
    ]

    await run_worker(monkeypatch, document_id, tenant_id, (chunks, 5, "general"))

    document = await load(factory, document_id)
    assert (document.status, document.chunk_count, document.page_count) == ("ready", 3, 5)
    assert document.chunker_version == AI_CONFIG.chunker_version
    assert (document.doc_type, document.chunk_method) == (None, "general")
    async with factory() as session:
        rows = (
            await session.scalars(
                select(Chunk).where(Chunk.document_id == document_id).order_by(Chunk.chunk_index)
            )
        ).all()
    assert [(r.tenant_id, r.chunk_index, r.page_number, r.content) for r in rows] == [
        (tenant_id, i, i + 1, f"text {i}") for i in range(3)
    ]
    assert [r.section_path for r in rows] == ["Mục 1", "Mục 2", None]
    assert (await quota(client, headers))["document_count"] == 1


@pytest.mark.parametrize(
    "result,message",
    [
        (RuntimeError("boom"), worker.FAILED_MESSAGE),
        (([], 2, "general"), worker.NO_TEXT_MESSAGE),
    ],
)
async def test_failure_releases_quota_once_and_keeps_row(context, monkeypatch, result, message):
    client, factory, headers, tenant_id, deleted_vectors = context
    document_id = await upload(client, headers)
    path = Path((await load(factory, document_id)).storage_path)

    await run_worker(monkeypatch, document_id, tenant_id, result)

    document = await load(factory, document_id)
    assert (document.status, document.error_message) == ("failed", message)
    assert (str(document_id), str(tenant_id)) in deleted_vectors
    assert not path.exists()
    assert (await quota(client, headers))["document_count"] == 0
    assert (await quota(client, headers))["storage_used_bytes"] == 0
    async with factory() as session:
        assert (
            await session.scalar(
                select(func.count()).select_from(Chunk).where(Chunk.document_id == document_id)
            )
            == 0
        )

    # Deleting the failed row must not release quota a second time.
    response = await client.delete(f"/v1/documents/{document_id}", headers=headers)
    assert response.status_code == 204
    assert (await quota(client, headers))["document_count"] == 0
    assert (await quota(client, headers))["storage_used_bytes"] == 0


async def test_reupload_replaces_failed_duplicate_but_not_active_one(context, monkeypatch):
    client, factory, headers, tenant_id, _ = context
    content = b"%PDF-1.4 " + uuid.uuid4().bytes
    failed_id = await upload(client, headers, content)

    duplicate = await client.post(
        "/v1/documents", headers=headers, files={"file": ("a.pdf", content, "application/pdf")}
    )
    assert duplicate.status_code == 409  # still processing

    await run_worker(monkeypatch, failed_id, tenant_id, RuntimeError("boom"))
    new_id = await upload(client, headers, content)

    assert new_id != failed_id
    assert await load(factory, failed_id) is None
    assert (await load(factory, new_id)).status == "processing"
    assert (await quota(client, headers))["document_count"] == 1


async def test_startup_recovery_fails_interrupted_documents(context):
    client, factory, headers, tenant_id, deleted_vectors = context
    document_id = await upload(client, headers)
    assert (await load(factory, document_id)).status == "processing"

    assert await worker.recover_interrupted_documents() >= 1

    document = await load(factory, document_id)
    assert (document.status, document.error_message) == ("failed", worker.INTERRUPTED_MESSAGE)
    assert (str(document_id), str(tenant_id)) in deleted_vectors
    assert (await quota(client, headers))["document_count"] == 0


async def set_status(factory, document_id, status):
    async with factory() as session:
        document = await session.get(Document, document_id)
        document.status = status
        await session.commit()


async def test_sweep_removes_vectors_of_non_ready_documents(context, monkeypatch):
    client, factory, headers, tenant_id, _ = context
    ready_id = await upload(client, headers)
    failed_id = await upload(client, headers)
    await set_status(factory, ready_id, "ready")
    await set_status(factory, failed_id, "failed")
    ghost_id = str(uuid.uuid4())
    removed = []

    async def vector_ids(scoped_tenant_id):
        if scoped_tenant_id == str(tenant_id):
            return {str(ready_id), str(failed_id), ghost_id}
        return set()

    async def record_delete(document_id, scoped_tenant_id):
        removed.append((document_id, scoped_tenant_id))

    monkeypatch.setattr(worker, "list_document_vector_ids", vector_ids)
    monkeypatch.setattr(worker, "delete_document_vectors", record_delete)

    count = await worker.sweep_orphan_vectors()

    assert set(removed) == {(str(failed_id), str(tenant_id)), (ghost_id, str(tenant_id))}
    assert count >= 2


async def test_sweep_failure_does_not_block_startup(context, monkeypatch):
    async def broken(_tenant_id):
        raise RuntimeError("chroma unavailable")

    monkeypatch.setattr(worker, "list_document_vector_ids", broken)

    await worker.sweep_orphan_vectors()
