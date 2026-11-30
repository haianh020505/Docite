"""Re-ingestion of ready documents produced by an older chunker or embedder.

Every call is scoped to the test tenant: the dev database holds real outdated documents
that these tests must never select.
"""

import pytest
from docite_ai.config import AI_CONFIG
from docite_ai.types import PageChunk
from sqlalchemy import delete, select

from app.models.chunk import Chunk
from app.models.document import Document
from app.workers import ingest_document as worker

from .test_ingestion_lifecycle import context, load, upload  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


async def make_ready(factory, document_id, tenant_id, version=None):
    async with factory() as session:
        document = await session.get(Document, document_id)
        document.status = "ready"
        document.chunk_count = 2
        document.page_count = 1
        document.chunker_version = version
        session.add_all(
            Chunk(
                tenant_id=tenant_id,
                document_id=document_id,
                chunk_index=i,
                page_number=1,
                content=f"old {i}",
            )
            for i in range(2)
        )
        await session.commit()


async def chunk_texts(factory, document_id):
    async with factory() as session:
        rows = await session.scalars(
            select(Chunk.content)
            .where(Chunk.document_id == document_id)
            .order_by(Chunk.chunk_index)
        )
        return list(rows)


@pytest.fixture
def events(monkeypatch):
    recorded = []

    async def record_delete(document_id, tenant_id):
        recorded.append(("delete", document_id))

    monkeypatch.setattr(worker, "delete_document_vectors", record_delete)
    return recorded


def fake_ingestion(monkeypatch, events, result):
    async def run(document_id, tenant_id, filename, file_bytes, doc_type):
        events.append(("ingest", document_id))
        if isinstance(result, Exception):
            raise result
        return result(document_id) if callable(result) else result

    monkeypatch.setattr(worker, "run_ingestion", run)


async def test_reingest_replaces_chunks_and_sets_version(context, monkeypatch, events):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id)
    new = [PageChunk(f"new {i}", str(document_id), "a.pdf", i + 1, i) for i in range(3)]
    fake_ingestion(monkeypatch, events, (new, 4, "general"))

    assert await worker.reingest_outdated(tenant_id=tenant_id) == (1, 1)

    document = await load(factory, document_id)
    assert (document.status, document.chunk_count, document.page_count) == ("ready", 3, 4)
    assert document.chunker_version == AI_CONFIG.chunker_version
    assert await chunk_texts(factory, document_id) == ["new 0", "new 1", "new 2"]
    assert events == [("delete", str(document_id)), ("ingest", str(document_id))]


async def test_reingest_skips_current_version(context, monkeypatch, events):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id, version=AI_CONFIG.chunker_version)
    fake_ingestion(monkeypatch, events, ([], 1, "general"))

    assert await worker.reingest_outdated(tenant_id=tenant_id) == (0, 0)
    assert events == []


async def test_reingest_failure_keeps_ready_and_old_chunks(context, monkeypatch, events):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id)
    fake_ingestion(monkeypatch, events, RuntimeError("boom"))

    assert await worker.reingest_outdated(tenant_id=tenant_id) == (1, 0)

    document = await load(factory, document_id)
    assert (document.status, document.chunker_version) == ("ready", None)
    assert await chunk_texts(factory, document_id) == ["old 0", "old 1"]


async def test_reingest_of_deleted_document_writes_nothing(context, monkeypatch, events):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id)

    async def delete_row(_document_id):
        async with factory() as session:
            await session.execute(delete(Document).where(Document.id == document_id))
            await session.commit()
        return [PageChunk("new", str(document_id), "a.pdf", 1, 0)], 1, "general"

    async def run(document_id_, tenant_id_, filename, file_bytes, doc_type):
        events.append(("ingest", document_id_))
        return await delete_row(document_id_)

    monkeypatch.setattr(worker, "run_ingestion", run)

    assert await worker.reingest_outdated(tenant_id=tenant_id) == (1, 0)
    assert await chunk_texts(factory, document_id) == []
    assert events.count(("delete", str(document_id))) == 2


async def test_reingest_dry_run_changes_nothing(context, monkeypatch, events):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id)
    fake_ingestion(monkeypatch, events, RuntimeError("must not run"))

    assert await worker.reingest_outdated(dry_run=True, tenant_id=tenant_id) == (1, 0)
    assert events == []
    assert await chunk_texts(factory, document_id) == ["old 0", "old 1"]
    assert (await load(factory, document_id)).chunker_version is None


async def set_doc_type(factory, document_id, doc_type):
    async with factory() as session:
        document = await session.get(Document, document_id)
        document.doc_type = doc_type
        await session.commit()


async def test_reingest_uses_row_override_and_records_method_and_paths(
    context,  # noqa: F811
    monkeypatch,
    events,  # noqa: F811
):
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id)
    await set_doc_type(factory, document_id, "slides")
    received = []

    async def run(document_id_, tenant_id_, filename, file_bytes, doc_type):
        received.append(doc_type)
        chunks = [
            PageChunk(f"slide {i}", document_id_, filename, i + 1, i, section_path=f"Slide {i}")
            for i in range(2)
        ]
        return chunks, 2, "slides"

    monkeypatch.setattr(worker, "run_ingestion", run)

    assert await worker.reingest_outdated(tenant_id=tenant_id) == (1, 1)

    assert received == ["slides"]
    document = await load(factory, document_id)
    assert (document.doc_type, document.chunk_method) == ("slides", "slides")
    async with factory() as session:
        rows = await session.scalars(
            select(Chunk.section_path)
            .where(Chunk.document_id == document_id)
            .order_by(Chunk.chunk_index)
        )
        assert list(rows) == ["Slide 0", "Slide 1"]


async def test_type_change_during_reingest_keeps_document_outdated(
    context,  # noqa: F811
    monkeypatch,
    events,  # noqa: F811
):
    client, factory, headers, tenant_id, _ = context
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id)

    async def run(document_id_, tenant_id_, filename, file_bytes, doc_type):
        # An admin changes the type while this run still chunks with the old one.
        await set_doc_type(factory, document_id, "legal")
        return [PageChunk("new", document_id_, filename, 1, 0)], 1, "general"

    monkeypatch.setattr(worker, "run_ingestion", run)

    assert await worker.reingest_outdated(tenant_id=tenant_id) == (1, 1)

    document = await load(factory, document_id)
    assert (document.doc_type, document.chunk_method) == ("legal", "general")
    # Still selected, so a lost follow-up run (failure, restart) is retried.
    assert document.chunker_version is None
