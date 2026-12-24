"""Chat titles: renaming, the automatic title, and the order of the list."""

import pytest
from docite_ai import pipeline
from docite_ai.types import Answer

from .test_ingestion_lifecycle import context  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


@pytest.fixture(autouse=True)
def fake_answer(monkeypatch):
    async def answer(*_args):
        return Answer("ok", [], False)

    monkeypatch.setattr(pipeline, "answer_question", answer)


async def new_chat(client, headers):
    created = await client.post("/v1/chat/sessions", headers=headers)
    return f"/v1/chat/sessions/{created.json()['id']}"


async def ask(client, headers, chat, question):
    response = await client.post(f"{chat}/messages", headers=headers, json={"content": question})
    assert response.status_code == 200, response.text


async def titles(client, headers):
    listed = await client.get("/v1/chat/sessions", headers=headers)
    return [item["title"] for item in listed.json()["items"]]


async def test_owner_renames_a_chat(context):  # noqa: F811
    client, _, headers, _, _ = context
    chat = await new_chat(client, headers)

    response = await client.patch(chat, headers=headers, json={"title": "  Tên mới  "})

    assert response.status_code == 200, response.text
    assert response.json()["title"] == "Tên mới"
    assert await titles(client, headers) == ["Tên mới"]


async def test_title_is_the_first_question(context):  # noqa: F811
    client, _, headers, _, _ = context
    chat = await new_chat(client, headers)

    await ask(client, headers, chat, "Câu một")
    await ask(client, headers, chat, "Câu hai")

    assert await titles(client, headers) == ["Câu một"]


async def test_renamed_chat_keeps_its_name(context):  # noqa: F811
    client, _, headers, _, _ = context
    chat = await new_chat(client, headers)
    await client.patch(chat, headers=headers, json={"title": "Tên mới"})

    await ask(client, headers, chat, "Câu một")

    assert await titles(client, headers) == ["Tên mới"]


async def test_rename_during_the_first_answer_wins(context, monkeypatch):  # noqa: F811
    client, _, headers, _, _ = context
    chat = await new_chat(client, headers)

    async def answer(*_args):
        renamed = await client.patch(chat, headers=headers, json={"title": "Tên mới"})
        assert renamed.status_code == 200, renamed.text
        return Answer("ok", [], False)

    monkeypatch.setattr(pipeline, "answer_question", answer)

    await ask(client, headers, chat, "Câu một")

    assert await titles(client, headers) == ["Tên mới"]


async def test_last_used_chat_is_listed_first(context):  # noqa: F811
    client, _, headers, _, _ = context
    first, second = await new_chat(client, headers), await new_chat(client, headers)
    await ask(client, headers, first, "Chat một")
    await ask(client, headers, second, "Chat hai")

    await ask(client, headers, first, "Hỏi thêm")

    assert await titles(client, headers) == ["Chat một", "Chat hai"]
