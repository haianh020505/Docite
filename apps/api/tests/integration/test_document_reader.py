"""Reading a document: stored text, original PDF and the citations that point into them."""

import uuid
from pathlib import Path

import pytest
from docite_ai import pipeline
from docite_ai.types import Answer, Citation

from .test_document_type import member_headers, outsider, ready_document  # noqa: F401
from .test_ingestion_lifecycle import context, load, upload  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


async def test_member_reads_chunks_in_order(context):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await ready_document(client, factory, headers, tenant_id)

    response = await client.get(
        f"/v1/documents/{document_id}/chunks", headers=await member_headers(client, headers)
    )

    assert response.status_code == 200, response.text
    assert response.json() == {
        "items": [
            {"chunk_index": i, "page_number": 1, "section_path": None, "content": f"old {i}"}
            for i in range(2)
        ]
    }


async def test_chunks_of_unready_document_is_409(context):  # noqa: F811
    client, _, headers, _, _ = context
    document_id = await upload(client, headers)

    response = await client.get(f"/v1/documents/{document_id}/chunks", headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == "Tài liệu chưa sẵn sàng để đọc."


async def test_member_opens_original_pdf(context):  # noqa: F811
    client, _, headers, _, _ = context
    content = b"%PDF-1.4 " + uuid.uuid4().bytes
    document_id = await upload(client, headers, content)

    response = await client.get(
        f"/v1/documents/{document_id}/file", headers=await member_headers(client, headers)
    )

    assert response.status_code == 200, response.text
    assert response.content == content
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["content-disposition"].startswith("inline")


async def test_file_missing_on_disk_is_404(context):  # noqa: F811
    client, factory, headers, _, _ = context
    document_id = await upload(client, headers)
    Path((await load(factory, document_id)).storage_path).unlink()

    response = await client.get(f"/v1/documents/{document_id}/file", headers=headers)

    assert response.status_code == 404


@pytest.mark.parametrize("path", ["chunks", "file"])
async def test_other_tenant_gets_404(context, outsider, path):  # noqa: F811
    client, factory, headers, tenant_id, _ = context
    document_id = await ready_document(client, factory, headers, tenant_id)

    response = await client.get(f"/v1/documents/{document_id}/{path}", headers=outsider)

    assert response.status_code == 404


async def test_chat_citation_payload(context, monkeypatch):  # noqa: F811
    client, _, headers, _, _ = context

    async def answer_question(*_args):
        return Answer("Có [[1]].", [Citation("d", "a.pdf", 3, "đoạn", 7, "Mục 1")])

    monkeypatch.setattr(pipeline, "answer_question", answer_question)
    session_id = (await client.post("/v1/chat/sessions", headers=headers)).json()["id"]
    url = f"/v1/chat/sessions/{session_id}/messages"

    sent = await client.post(url, headers=headers, json={"content": "Hỏi?"})
    listed = await client.get(url, headers=headers)

    citation = {
        "document_id": "d",
        "filename": "a.pdf",
        "page_number": 3,
        "excerpt": "đoạn",
        "chunk_index": 7,
        "section_path": "Mục 1",
    }
    assert sent.status_code == 200, sent.text
    assert sent.json()["citations"] == [citation]
    assert listed.json()["items"][-1]["sources"] == [citation]
