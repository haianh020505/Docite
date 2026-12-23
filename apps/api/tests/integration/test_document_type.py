"""Document type override on upload and admin type change with background re-ingest."""

import uuid

import pytest
from docite_ai.config import AI_CONFIG
from docite_ai.types import PageChunk
from sqlalchemy import delete, update
from sqlalchemy.exc import IntegrityError

from app.api.v1 import documents as documents_api
from app.models.document import Document
from app.models.organization import Tenant
from app.workers import ingest_document as worker

from .test_ingestion_lifecycle import context, load, quota, upload  # noqa: F401
from .test_reingest import events, fake_ingestion, make_ready  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]

INVALID = "Loại tài liệu không hợp lệ."
NOT_READY = "Chỉ đổi được loại của tài liệu đã sẵn sàng."


def pdf():
    return {"file": ("a.pdf", b"%PDF-1.4 " + uuid.uuid4().bytes, "application/pdf")}


@pytest.fixture
def scheduled(monkeypatch):
    """Record re-ingest tasks the PATCH endpoint schedules instead of running them."""
    tasks = []

    async def record(*args):
        tasks.append(args)

    monkeypatch.setattr(documents_api, "reingest_document", record)
    return tasks


@pytest.fixture
async def outsider(context):  # noqa: F811
    """Admin headers of a second tenant, removed after the test."""
    client, factory, *_ = context
    response = await client.post(
        "/v1/auth/register",
        json={
            "tenant_name": "Document type outsider",
            "email": f"{uuid.uuid4()}@doctype.test",
            "password": "password-123",
        },
    )
    assert response.status_code == 201
    yield {"Authorization": f"Bearer {response.json()['access_token']}"}
    async with factory() as session:
        await session.execute(
            delete(Tenant).where(Tenant.id == uuid.UUID(response.json()["tenant"]["id"]))
        )
        await session.commit()


async def member_headers(client, admin_headers):
    invite = await client.post(
        "/v1/members/invites", headers=admin_headers, json={"role": "member"}
    )
    member = await client.post(
        "/v1/auth/register-with-invite",
        json={
            "invite_code": invite.json()["code"],
            "email": f"{uuid.uuid4()}@doctype.test",
            "password": "password-123",
        },
    )
    assert member.status_code == 201
    return {"Authorization": f"Bearer {member.json()['access_token']}"}


async def ready_document(client, factory, headers, tenant_id):
    document_id = await upload(client, headers)
    await make_ready(factory, document_id, tenant_id, version=AI_CONFIG.chunker_version)
    return document_id


async def test_upload_rejects_unknown_doc_type(context, tmp_path):  # noqa: F811
    client, _, headers, _, _ = context

    response = await client.post(
        "/v1/documents", headers=headers, data={"doc_type": "topic"}, files=pdf()
    )

    assert response.status_code == 422
    assert response.json()["detail"] == INVALID
    assert (await quota(client, headers))["document_count"] == 0
    assert (await quota(client, headers))["storage_used_bytes"] == 0
    assert list(tmp_path.iterdir()) == []


async def test_upload_passes_override_to_worker(context, monkeypatch):  # noqa: F811
    client, factory, headers, _, _ = context
    tasks = []

    async def record(*args):
        tasks.append(args)

    monkeypatch.setattr(documents_api, "ingest_document", record)

    response = await client.post(
        "/v1/documents", headers=headers, data={"doc_type": "legal"}, files=pdf()
    )

    assert response.status_code == 201, response.text
    document_id = uuid.UUID(response.json()["id"])
    assert (await load(factory, document_id)).doc_type == "legal"
    assert "legal" in tasks[0]

    # The worker forwards the override to the chunking pipeline and records what it applied.
    received = []

    async def pipeline(*args):
        received.append(args[4])
        return [PageChunk("Điều 1. Phạm vi", str(document_id), "a.pdf", 1, 0)], 1, "legal"

    monkeypatch.setattr(worker, "run_ingestion", pipeline)
    await worker.ingest_document(*tasks[0])

    assert received == ["legal"]
    assert (await load(factory, document_id)).chunk_method == "legal"


async def test_upload_and_patch_accept_report(context, monkeypatch, scheduled):  # noqa: F811
    client, factory, headers, tenant_id, _ = context

    async def skip(*args):
        pass

    monkeypatch.setattr(documents_api, "ingest_document", skip)

    response = await client.post(
        "/v1/documents", headers=headers, data={"doc_type": "report"}, files=pdf()
    )
    assert response.status_code == 201, response.text
    assert (await load(factory, uuid.UUID(response.json()["id"]))).doc_type == "report"

    document_id = await ready_document(client, factory, headers, tenant_id)
    response = await client.patch(
        f"/v1/documents/{document_id}", headers=headers, json={"doc_type": "report"}
    )
    assert response.status_code == 200, response.text
    assert response.json()["doc_type"] == "report"
    assert len(scheduled) == 1

    # Automatic detection stores its result in chunk_method, under the same constraint.
    async with factory() as session:
        await session.execute(
            update(Document).where(Document.id == document_id).values(chunk_method="report")
        )
        await session.commit()


async def test_patch_requires_admin(context, scheduled):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await ready_document(client, factory, headers, tenant_id)

    response = await client.patch(
        f"/v1/documents/{document_id}",
        headers=await member_headers(client, headers),
        json={"doc_type": "legal"},
    )

    assert response.status_code == 403
    assert (await load(factory, document_id)).doc_type is None
    assert scheduled == []


async def test_patch_other_tenant_document_is_404(context, outsider, scheduled):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await ready_document(client, factory, headers, tenant_id)

    response = await client.patch(
        f"/v1/documents/{document_id}", headers=outsider, json={"doc_type": "legal"}
    )

    assert response.status_code == 404
    document = await load(factory, document_id)
    assert (document.doc_type, document.chunker_version) == (None, AI_CONFIG.chunker_version)
    assert scheduled == []


async def test_patch_processing_document_is_409(context, scheduled):  # noqa: F811
    client, factory, headers, _, _ = context
    document_id = await upload(client, headers)

    response = await client.patch(
        f"/v1/documents/{document_id}", headers=headers, json={"doc_type": "legal"}
    )

    assert response.status_code == 409
    assert response.json()["detail"] == NOT_READY
    assert (await load(factory, document_id)).doc_type is None
    assert scheduled == []


async def test_patch_same_value_schedules_nothing(context, scheduled):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await ready_document(client, factory, headers, tenant_id)
    url = f"/v1/documents/{document_id}"

    response = await client.patch(url, headers=headers, json={"doc_type": None})

    assert response.status_code == 200
    assert response.json()["doc_type"] is None
    assert (await load(factory, document_id)).chunker_version == AI_CONFIG.chunker_version
    # Invalid bodies, including a missing key, are rejected rather than read as "automatic".
    for body in ({"doc_type": "topic"}, {"doc_type": ["legal"]}, {}):
        response = await client.patch(url, headers=headers, json=body)
        assert response.status_code == 422, body
        assert response.json()["detail"] == INVALID
    assert scheduled == []


async def test_patch_marks_document_outdated_so_failed_reingest_is_retried(
    context,  # noqa: F811
    monkeypatch,
    events,  # noqa: F811
):
    client, factory, headers, tenant_id, _ = context
    document_id = await ready_document(client, factory, headers, tenant_id)
    fake_ingestion(monkeypatch, events, RuntimeError("boom"))

    # The background re-ingest runs inside the request here, and fails.
    response = await client.patch(
        f"/v1/documents/{document_id}", headers=headers, json={"doc_type": "legal"}
    )

    assert response.status_code == 200, response.text
    assert response.json()["doc_type"] == "legal"
    assert events == [("delete", str(document_id)), ("ingest", str(document_id))]
    document = await load(factory, document_id)
    assert (document.status, document.doc_type, document.chunker_version) == (
        "ready",
        "legal",
        None,
    )
    assert await worker.reingest_outdated(tenant_id=tenant_id) == (1, 0)


async def test_queued_type_changes_coalesce_into_one_reingest(
    context,  # noqa: F811
    monkeypatch,
    scheduled,
    events,  # noqa: F811
):
    client, factory, headers, tenant_id, _ = context
    document_id = await ready_document(client, factory, headers, tenant_id)
    received = []

    async def run(document_id_, tenant_id_, filename, file_bytes, doc_type):
        received.append(doc_type)
        return [PageChunk("new", document_id_, filename, 1, 0)], 1, doc_type

    monkeypatch.setattr(worker, "run_ingestion", run)
    for doc_type in ("legal", "slides"):
        response = await client.patch(
            f"/v1/documents/{document_id}", headers=headers, json={"doc_type": doc_type}
        )
        assert response.status_code == 200, response.text

    assert [await worker.reingest_document(*task) for task in scheduled] == [True, True]

    # The first queued run chunks the latest type; the second finds the document current.
    assert received == ["slides"]
    document = await load(factory, document_id)
    assert (document.chunk_method, document.chunker_version) == (
        "slides",
        AI_CONFIG.chunker_version,
    )


async def test_payload_exposes_doc_type_and_chunk_method(context):  # noqa: F811
    client, factory, headers, _, _ = context
    response = await client.post(
        "/v1/documents", headers=headers, data={"doc_type": "slides"}, files=pdf()
    )
    assert response.status_code == 201
    assert (response.json()["doc_type"], response.json()["chunk_method"]) == ("slides", None)
    document_id = response.json()["id"]
    async with factory() as session:
        await session.execute(
            update(Document)
            .where(Document.id == uuid.UUID(document_id))
            .values(status="ready", chunk_method="slides")
        )
        await session.commit()

    item = (await client.get(f"/v1/documents/{document_id}", headers=headers)).json()
    listed = (await client.get("/v1/documents", headers=headers)).json()["items"]

    assert (item["doc_type"], item["chunk_method"]) == ("slides", "slides")
    assert [(i["doc_type"], i["chunk_method"]) for i in listed] == [("slides", "slides")]


@pytest.mark.parametrize("column", ["doc_type", "chunk_method"])
async def test_database_rejects_unknown_type(context, column):  # noqa: F811
    client, factory, headers, _, _ = context
    document_id = await upload(client, headers)

    async with factory() as session:
        with pytest.raises(IntegrityError):
            await session.execute(
                update(Document).where(Document.id == document_id).values({column: "topic"})
            )
