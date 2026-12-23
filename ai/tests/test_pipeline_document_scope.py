"""answer_question searches only the documents the API marks as ready."""

from types import SimpleNamespace
from typing import Any

import pytest

from docite_ai import pipeline
from docite_ai.config import AI_CONFIG
from docite_ai.types import PageChunk, RetrievedChunk


class RecordingEmbedder:
    def __init__(self) -> None:
        self.calls: list[list[str]] = []

    def embed(self, texts: list[str], batch_size: int = 256) -> Any:
        import numpy as np

        self.calls.append(list(texts))
        return iter([np.zeros(3) for _ in texts])


class RecordingStore:
    def __init__(self, results: list[Any] | None = None) -> None:
        self.calls: list[tuple[Any, ...]] = []
        self.results = results or []

    async def search(
        self, query_embedding: list[float], tenant_id: str, top_k: int, document_ids: list[str]
    ) -> list[Any]:
        self.calls.append((tenant_id, top_k, document_ids))
        return self.results


@pytest.mark.asyncio
async def test_answer_without_ready_documents_refuses_without_search(monkeypatch) -> None:
    embedder, store = RecordingEmbedder(), RecordingStore()
    monkeypatch.setattr(pipeline, "_embedder", embedder)
    monkeypatch.setattr(pipeline, "_vector_store", store)

    answer = await pipeline.answer_question("Câu hỏi?", "tenant-a", [])

    assert answer.has_source is False
    assert answer.citations == []
    assert embedder.calls == []
    assert store.calls == []


@pytest.mark.asyncio
async def test_answer_passes_document_ids_to_search(monkeypatch) -> None:
    store = RecordingStore()
    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", store)

    await pipeline.answer_question("Câu hỏi?", "tenant-a", ["d1"])

    assert len(store.calls) == 1
    tenant_id, _top_k, document_ids = store.calls[0]
    assert tenant_id == "tenant-a"
    assert document_ids == ["d1"]


def hit(score: float) -> RetrievedChunk:
    return RetrievedChunk(PageChunk("text", "d1", "a.pdf", 1, 0), score)


@pytest.mark.asyncio
async def test_retrieve_drops_hits_below_threshold(monkeypatch) -> None:
    hits = [hit(0.9), hit(AI_CONFIG.no_source_threshold), hit(0.1)]
    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", RecordingStore(hits))

    assert await pipeline.retrieve("q", "tenant-a", ["d1"]) == hits[:2]


@pytest.mark.asyncio
async def test_retrieve_without_documents_skips_embedding(monkeypatch) -> None:
    embedder, store = RecordingEmbedder(), RecordingStore([hit(0.9)])
    monkeypatch.setattr(pipeline, "_embedder", embedder)
    monkeypatch.setattr(pipeline, "_vector_store", store)

    assert await pipeline.retrieve("q", "tenant-a", []) == []
    assert embedder.calls == []
    assert store.calls == []


@pytest.mark.asyncio
async def test_retrieve_embeds_lowercase_query_with_prefix(monkeypatch) -> None:
    embedder = RecordingEmbedder()
    monkeypatch.setattr(pipeline, "_embedder", embedder)
    monkeypatch.setattr(pipeline, "_vector_store", RecordingStore())

    await pipeline.retrieve("BÁO CÁO HACCP?", "tenant-a", ["d1"])

    assert embedder.calls == [["query: báo cáo haccp?"]]


@pytest.mark.asyncio
async def test_ingest_embeds_lowercase_passages_and_stores_plain_text(monkeypatch) -> None:
    class UpsertStore:
        def __init__(self) -> None:
            self.chunks: list[PageChunk] = []

        async def upsert(self, chunks, embeddings, tenant_id) -> None:
            self.chunks = list(chunks)

    embedder, store = RecordingEmbedder(), UpsertStore()
    chunks = [PageChunk("ĐƠN VỊ", "d1", "a.pdf", 1, 0), PageChunk("b", "d1", "a.pdf", 1, 1)]
    monkeypatch.setattr(pipeline, "_embedder", embedder)
    monkeypatch.setattr(pipeline, "_vector_store", store)
    monkeypatch.setattr(pipeline, "_extract_chunks", lambda *args: (chunks, 1, "general", "A"))

    await pipeline.ingest_document("d1", "tenant-a", "a.pdf", b"%PDF")

    assert embedder.calls == [["passage: a\nđơn vị", "passage: a\nb"]]
    assert [c.text for c in store.chunks] == ["ĐƠN VỊ", "b"]


def test_vector_store_uses_v2_collection() -> None:
    assert pipeline._vector_store.collection.name == "docite_chunks_v2"


@pytest.mark.asyncio
async def test_context_shows_section_path(monkeypatch) -> None:
    import groq

    sent: list[dict[str, str]] = []

    class FakeGroq:
        def __init__(self) -> None:
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

        async def create(self, messages: list[dict[str, str]], **_: Any) -> Any:
            sent.extend(messages)
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content="Trả lời"))]
            )

    path = "Quy trình hoàn tiền › Bước 4–7"
    hits = [
        RetrievedChunk(PageChunk("bốn", "d1", "a.pdf", 1, 0, 1, path), 0.9),
        RetrievedChunk(PageChunk("hai", "d2", "b.pdf", 2, 0), 0.9),
    ]
    monkeypatch.setattr(groq, "AsyncGroq", FakeGroq)
    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", RecordingStore(hits))

    await pipeline.answer_question("Câu hỏi?", "tenant-a", ["d1", "d2"])

    context = sent[-1]["content"]
    assert f"[a.pdf, {path}, trang 1]\nbốn" in context
    assert "[b.pdf, trang 2]\nhai" in context
