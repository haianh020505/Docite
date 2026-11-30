"""Document upload/delete side effects and chat failure handling."""

import asyncio
import uuid
from pathlib import Path

import httpx
import pytest
from docite_ai import pipeline
from docite_ai.types import Answer
from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.v1 import documents as documents_api
from app.core.config import settings
from app.db.session import get_session
from app.main import app
from app.models.document import Document
from app.models.message import Message
from app.models.organization import Tenant
from app.repositories import documents as documents_repo

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


@pytest.fixture
async def context(tmp_path, monkeypatch):
    engine = create_async_engine(settings.database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    tenant_ids = []
    deleted_vectors = []

    async def no_ingestion(*_args):
        return 0

    async def record_vector_delete(document_id, tenant_id):
        deleted_vectors.append((document_id, tenant_id))

    # Keep tests away from the real upload directory, Chroma store and embedding model.
    monkeypatch.setattr(settings, "upload_dir", tmp_path)
    monkeypatch.setattr(documents_api, "ingest_document", no_ingestion)
    monkeypatch.setattr(documents_repo, "delete_document_vectors", record_vector_delete)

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
                "tenant_name": "Document delete test",
                "email": f"{uuid.uuid4()}@docs.test",
                "password": "password-123",
            },
        )
        assert owner.status_code == 201
        body = owner.json()
        tenant_ids.append(uuid.UUID(body["tenant"]["id"]))
        headers = {"Authorization": f"Bearer {body['access_token']}"}
        yield client, factory, headers, body["tenant"]["id"], deleted_vectors, monkeypatch
    app.dependency_overrides.pop(get_session, None)
    async with factory() as session:
        await session.execute(delete(Tenant).where(Tenant.id.in_(tenant_ids)))
        await session.commit()
    await engine.dispose()


async def upload(client, headers):
    response = await client.post(
        "/v1/documents",
        headers=headers,
        files={"file": ("tài liệu.pdf", b"%PDF-1.4 " + uuid.uuid4().bytes, "application/pdf")},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def stored(factory, document_id):
    async with factory() as session:
        return await session.get(Document, uuid.UUID(document_id))


async def mark_ready(factory, document_id):
    async with factory() as session:
        await session.execute(
            update(Document).where(Document.id == uuid.UUID(document_id)).values(status="ready")
        )
        await session.commit()


async def quota(client, headers):
    return (await client.get("/v1/documents", headers=headers)).json()["quota"]


async def test_delete_while_processing_is_rejected_and_keeps_everything(context):
    client, factory, headers, _, deleted_vectors, _ = context
    document = await upload(client, headers)
    path = Path((await stored(factory, document["id"])).storage_path)

    response = await client.delete(f"/v1/documents/{document['id']}", headers=headers)

    assert response.status_code == 409
    assert path.is_file()
    assert await stored(factory, document["id"]) is not None
    assert deleted_vectors == []
    assert (await quota(client, headers))["document_count"] == 1


async def test_delete_removes_row_vectors_file_and_releases_quota(context):
    client, factory, headers, tenant_id, deleted_vectors, _ = context
    document = await upload(client, headers)
    path = Path((await stored(factory, document["id"])).storage_path)
    await mark_ready(factory, document["id"])

    response = await client.delete(f"/v1/documents/{document['id']}", headers=headers)

    assert response.status_code == 204
    assert await stored(factory, document["id"]) is None
    assert deleted_vectors == [(document["id"], tenant_id)]
    assert not path.exists()
    assert (await quota(client, headers))["document_count"] == 0
    assert (await quota(client, headers))["storage_used_bytes"] == 0


async def test_vector_store_failure_does_not_fail_committed_delete(context):
    client, factory, headers, _, _, monkeypatch = context
    document = await upload(client, headers)
    path = Path((await stored(factory, document["id"])).storage_path)
    await mark_ready(factory, document["id"])

    async def broken(*_args):
        raise RuntimeError("chroma unavailable")

    monkeypatch.setattr(documents_repo, "delete_document_vectors", broken)
    response = await client.delete(f"/v1/documents/{document['id']}", headers=headers)

    assert response.status_code == 204
    assert await stored(factory, document["id"]) is None
    assert not path.exists()


async def test_upload_rejects_non_pdf_content_without_using_quota(context):
    client, _, headers, _, _, _ = context

    response = await client.post(
        "/v1/documents",
        headers=headers,
        files={"file": ("fake.pdf", b"MZ not a pdf", "application/pdf")},
    )

    assert response.status_code == 422
    assert (await quota(client, headers))["document_count"] == 0


async def test_failed_upload_commit_removes_written_file(context, tmp_path):
    client, _, headers, tenant_id, _, monkeypatch = context

    async def failing_commit(_self):
        raise RuntimeError("database unavailable")

    monkeypatch.setattr(AsyncSession, "commit", failing_commit)
    with pytest.raises(RuntimeError):
        await client.post(
            "/v1/documents",
            headers=headers,
            files={"file": ("a.pdf", b"%PDF-1.4 " + uuid.uuid4().bytes, "application/pdf")},
        )
    monkeypatch.undo()  # teardown needs the real commit

    assert list((tmp_path / tenant_id).glob("*.pdf")) == []


async def test_chat_answer_failure_returns_retryable_503(context):
    client, _, headers, _, _, monkeypatch = context

    async def broken(*_args):
        raise RuntimeError("groq unavailable")

    monkeypatch.setattr(pipeline, "answer_question", broken)
    chat = await client.post("/v1/chat/sessions", headers=headers)
    response = await client.post(
        f"/v1/chat/sessions/{chat.json()['id']}/messages",
        headers=headers,
        json={"content": "Câu hỏi?"},
    )

    assert response.status_code == 503
    assert response.json()["detail"] == "Hệ thống trả lời đang bận, vui lòng thử lại sau."


async def test_chat_searches_only_ready_documents(context):
    client, factory, headers, tenant_id, _, monkeypatch = context
    ready = await upload(client, headers)
    failed = await upload(client, headers)
    await upload(client, headers)  # stays processing
    await mark_ready(factory, ready["id"])
    async with factory() as session:
        await session.execute(
            update(Document).where(Document.id == uuid.UUID(failed["id"])).values(status="failed")
        )
        await session.commit()
    calls = []

    async def fake_answer(question, scoped_tenant_id, document_ids):
        calls.append((question, scoped_tenant_id, document_ids))
        return Answer(text="ok", citations=[], has_source=False)

    monkeypatch.setattr(pipeline, "answer_question", fake_answer)
    chat = await client.post("/v1/chat/sessions", headers=headers)
    response = await client.post(
        f"/v1/chat/sessions/{chat.json()['id']}/messages",
        headers=headers,
        json={"content": "Câu hỏi?"},
    )

    assert response.status_code == 200, response.text
    assert calls == [("Câu hỏi?", tenant_id, [ready["id"]])]


def cite(document_id, page):
    return {
        "document_id": str(document_id),
        "filename": "x.pdf",
        "page_number": page,
        "excerpt": "secret",
    }


async def add_message(factory, tenant_id, session_id, sources):
    async with factory() as session:
        message = Message(
            tenant_id=uuid.UUID(tenant_id),
            session_id=uuid.UUID(session_id),
            role="assistant",
            content="Trả lời có trích dẫn",
            sources=sources,
        )
        session.add(message)
        await session.commit()
        return message.id


async def stored_message(factory, message_id):
    async with factory() as session:
        return await session.get(Message, message_id)


async def test_delete_redacts_citations_across_sessions_in_tenant_only(context):
    client, factory, headers, tenant_id, _, _ = context
    doc_a = (await upload(client, headers))["id"]
    doc_b = (await upload(client, headers))["id"]
    await mark_ready(factory, doc_a)
    await mark_ready(factory, doc_b)
    session_1 = (await client.post("/v1/chat/sessions", headers=headers)).json()["id"]
    session_2 = (await client.post("/v1/chat/sessions", headers=headers)).json()["id"]
    other = await client.post(
        "/v1/auth/register",
        json={
            "tenant_name": "Other tenant",
            "email": f"{uuid.uuid4()}@docs.test",
            "password": "password-123",
        },
    )
    assert other.status_code == 201
    other_tenant = other.json()["tenant"]["id"]
    try:
        other_headers = {"Authorization": f"Bearer {other.json()['access_token']}"}
        other_session = (await client.post("/v1/chat/sessions", headers=other_headers)).json()["id"]
        m1 = await add_message(factory, tenant_id, session_1, [cite(doc_a, 1), cite(doc_b, 2)])
        m2 = await add_message(factory, tenant_id, session_2, [cite(doc_a, 3)])
        m3 = await add_message(factory, tenant_id, session_1, [cite(doc_b, 4)])
        m4 = await add_message(factory, other_tenant, other_session, [cite(doc_a, 5)])

        response = await client.delete(f"/v1/documents/{doc_a}", headers=headers)

        assert response.status_code == 204
        assert (await stored_message(factory, m1)).sources == [{"deleted": True}, cite(doc_b, 2)]
        assert (await stored_message(factory, m2)).sources == [{"deleted": True}]
        assert (await stored_message(factory, m3)).sources == [cite(doc_b, 4)]
        assert (await stored_message(factory, m4)).sources == [cite(doc_a, 5)]
        for message_id in (m1, m2, m3, m4):
            assert (await stored_message(factory, message_id)).content == "Trả lời có trích dẫn"
    finally:
        async with factory() as session:
            await session.execute(delete(Tenant).where(Tenant.id == uuid.UUID(other_tenant)))
            await session.commit()


async def test_failed_redaction_keeps_document(context):
    client, factory, headers, _, deleted_vectors, monkeypatch = context
    document = await upload(client, headers)
    await mark_ready(factory, document["id"])

    async def broken(*_args):
        raise RuntimeError("redaction failed")

    monkeypatch.setattr(documents_api, "redact_document_citations", broken)

    with pytest.raises(RuntimeError):
        await client.delete(f"/v1/documents/{document['id']}", headers=headers)

    assert await stored(factory, document["id"]) is not None
    assert deleted_vectors == []


async def test_concurrent_deletes_of_co_cited_documents_redact_both(context):
    # The tenant-row lock taken by release_quota serializes the two deletes, so the
    # second one reads the first one's redaction instead of overwriting it.
    client, factory, headers, tenant_id, _, _ = context
    doc_a = (await upload(client, headers))["id"]
    doc_b = (await upload(client, headers))["id"]
    await mark_ready(factory, doc_a)
    await mark_ready(factory, doc_b)
    chat = (await client.post("/v1/chat/sessions", headers=headers)).json()["id"]
    message = await add_message(factory, tenant_id, chat, [cite(doc_a, 1), cite(doc_b, 2)])

    responses = await asyncio.gather(
        client.delete(f"/v1/documents/{doc_a}", headers=headers),
        client.delete(f"/v1/documents/{doc_b}", headers=headers),
    )

    assert [response.status_code for response in responses] == [204, 204]
    assert (await stored_message(factory, message)).sources == [{"deleted": True}] * 2
