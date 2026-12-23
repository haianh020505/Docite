"""Reading a document: stored text, original PDF and the citations that point into them."""

import pytest
from docite_ai import pipeline
from docite_ai.types import Answer, Citation

from .test_ingestion_lifecycle import context  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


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
