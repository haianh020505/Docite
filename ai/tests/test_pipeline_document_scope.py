"""answer_question searches only the documents the API marks as ready."""

import asyncio
import logging
import time
import unicodedata
from dataclasses import replace
from types import SimpleNamespace
from typing import Any

import pytest

from docite_ai import pipeline
from docite_ai.config import AI_CONFIG
from docite_ai.types import Answer, Citation, PageChunk, RetrievedChunk
from docite_ai.vectorstore import ChromaVectorStore


class RecordingEmbedder:
    def __init__(self) -> None:
        self.calls: list[list[str]] = []

    def embed(self, texts: list[str], batch_size: int = 256) -> Any:
        import numpy as np

        self.calls.append(list(texts))
        return iter([np.zeros(3) for _ in texts])


class RecordingStore:
    def __init__(
        self, results: list[Any] | None = None, sparse_results: list[Any] | None = None
    ) -> None:
        self.calls: list[tuple[Any, ...]] = []
        self.sparse_calls: list[tuple[Any, ...]] = []
        self.results = results or []
        self.sparse_results = sparse_results or []

    async def search(
        self, query_embedding: list[float], tenant_id: str, top_k: int, document_ids: list[str]
    ) -> list[Any]:
        self.calls.append((tenant_id, top_k, document_ids))
        return self.results

    async def sparse_search(
        self, query: str, tenant_id: str, top_k: int, document_ids: list[str]
    ) -> list[Any]:
        self.sparse_calls.append((query, tenant_id, top_k, document_ids))
        return self.sparse_results


@pytest.fixture(autouse=True)
def rerank(monkeypatch) -> None:
    """Keep the fused order and score every hit 1.0; tests never load the real model."""
    monkeypatch.setattr(
        pipeline, "rerank", lambda _question, hits: [replace(h, score=1.0) for h in hits]
    )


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


def hit(score: float, index: int = 0) -> RetrievedChunk:
    return RetrievedChunk(PageChunk("text", "d1", "a.pdf", 1, index), score)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "best, found",
    [(AI_CONFIG.no_source_threshold, [1, 0]), (AI_CONFIG.no_source_threshold - 0.01, [])],
)
async def test_best_score_decides_refusal(monkeypatch, best, found) -> None:
    # A vector score of 0.1 does not refuse, and a weak passage beside a good one stays.
    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", RecordingStore([hit(0.1, 0)], [hit(7.5, 1)]))
    monkeypatch.setattr(pipeline, "rerank", lambda _question, _hits: [hit(best, 1), hit(-9.0, 0)])

    chunks = await pipeline.retrieve("q", "tenant-a", ["d1"])

    assert [c.chunk.chunk_index for c in chunks] == found


@pytest.mark.asyncio
async def test_question_with_context_is_not_refused(monkeypatch) -> None:
    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", RecordingStore([hit(0.9)]))
    monkeypatch.setattr(pipeline, "rerank", lambda _question, _hits: [hit(-9.0)])

    chunks = await pipeline.retrieve("Em là nhân viên mới. Hạn nộp?", "tenant-a", ["d1"])

    assert len(chunks) == 1


@pytest.mark.asyncio
async def test_decomposed_question_is_composed(monkeypatch) -> None:
    # Some Vietnamese keyboards type "ạ" as "a" and a separate mark; stored text is composed.
    asked = []
    embedder, store = RecordingEmbedder(), RecordingStore([hit(0.9)])
    monkeypatch.setattr(pipeline, "_embedder", embedder)
    monkeypatch.setattr(pipeline, "_vector_store", store)
    monkeypatch.setattr(pipeline, "rerank", lambda q, hits: asked.append(q) or hits)

    await pipeline.retrieve(unicodedata.normalize("NFD", "hạn nộp"), "tenant-a", ["d1"])

    assert asked == ["hạn nộp"]
    assert embedder.calls == [["query: hạn nộp"]]
    assert store.sparse_calls[0][0] == "hạn nộp"


@pytest.mark.asyncio
async def test_simultaneous_questions_are_reranked_one_at_a_time(monkeypatch) -> None:
    running, most = 0, 0

    def slow(_question: str, hits: list[RetrievedChunk]) -> list[RetrievedChunk]:
        nonlocal running, most
        running += 1
        most = max(most, running)
        time.sleep(0.05)
        running -= 1
        return hits

    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", RecordingStore([hit(0.9)]))
    monkeypatch.setattr(pipeline, "rerank", slow)

    results = await asyncio.gather(*(pipeline.retrieve("q", "tenant-a", ["d1"]) for _ in range(4)))

    assert [len(chunks) for chunks in results] == [1, 1, 1, 1]
    assert most == 1


@pytest.mark.asyncio
async def test_reranker_reads_the_eight_best_fused_hits(monkeypatch) -> None:
    calls = []

    def record(question: str, hits: list[RetrievedChunk]) -> list[RetrievedChunk]:
        calls.append((question, [h.chunk.chunk_index for h in hits]))
        return hits

    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(
        pipeline, "_vector_store", RecordingStore([hit(0.9, index) for index in range(30)])
    )
    monkeypatch.setattr(pipeline, "rerank", record)

    await pipeline.retrieve("Điều 188?", "tenant-a", ["d1"])

    assert calls == [("Điều 188?", list(range(8)))]


@pytest.mark.asyncio
async def test_reranker_failure_keeps_fused_order(monkeypatch, caplog) -> None:
    def fail(_question: str, _hits: list[RetrievedChunk]) -> list[RetrievedChunk]:
        raise RuntimeError("model file missing")

    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(
        pipeline, "_vector_store", RecordingStore([hit(0.9, 0), hit(0.8, 1)], [hit(7.5, 1)])
    )
    monkeypatch.setattr(pipeline, "rerank", fail)

    with caplog.at_level(logging.ERROR):
        chunks = await pipeline.retrieve("q", "tenant-a", ["d1"])

    assert [c.chunk.chunk_index for c in chunks] == [1, 0]
    assert "RuntimeError: model file missing" in caplog.text  # with its traceback


@pytest.mark.asyncio
async def test_retrieve_passes_scope_to_both_searches(monkeypatch) -> None:
    store = RecordingStore([hit(0.9)])
    monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", store)

    await pipeline.retrieve("Điều 188?", "tenant-a", ["d1"])

    assert store.calls == [("tenant-a", 30, ["d1"])]
    assert store.sparse_calls == [("Điều 188?", "tenant-a", 30, ["d1"])]


@pytest.fixture
def ingest(monkeypatch, tmp_path):
    """Store texts as one document through the real pipeline and store; every vector is equal."""
    import numpy as np

    class EqualEmbedder:
        def embed(self, texts: list[str], batch_size: int = 256) -> Any:
            return iter([np.ones(3) for _ in texts])

    monkeypatch.setattr(pipeline, "_embedder", EqualEmbedder())
    monkeypatch.setattr(pipeline, "_vector_store", ChromaVectorStore(str(tmp_path), "scope"))

    async def run(tenant_id: str, document_id: str, *texts: str) -> None:
        chunks = [PageChunk(t, document_id, "a.pdf", 1, i) for i, t in enumerate(texts)]
        monkeypatch.setattr(pipeline, "_extract_chunks", lambda *_: (chunks, 1, "general", "A"))
        await pipeline.ingest_document(document_id, tenant_id, "a.pdf", b"%PDF")

    return run


@pytest.mark.asyncio
async def test_cross_tenant_retrieval(ingest) -> None:
    await ingest("tenant-a", "a1", "hồ sơ đăng ký", "thời hạn nộp", "phí thẩm định")
    await ingest("tenant-b", "b1", "mật khẩu két sắt", "hồ sơ mật", "thời hạn mật")

    chunks = await pipeline.retrieve("mật khẩu két sắt", "tenant-a", ["a1", "b1"])

    assert {c.chunk.document_id for c in chunks} == {"a1"}


@pytest.mark.asyncio
async def test_retrieve_with_one_short_document(ingest) -> None:
    # BM25 gives a word found in every chunk no weight, so the vector search has to answer.
    await ingest("tenant-a", "a1", "hồ sơ đăng ký")

    [found] = await pipeline.retrieve("hồ sơ", "tenant-a", ["a1"])

    assert found.chunk.text == "hồ sơ đăng ký"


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


PATH = "Quy trình hoàn tiền › Bước 4–7"
HITS = [
    RetrievedChunk(PageChunk("bốn", "d1", "a.pdf", 1, 0, 1, PATH), 0.9),
    RetrievedChunk(PageChunk("hai", "d2", "b.pdf", 2, 0), 0.9),
]


@pytest.fixture
def ask(monkeypatch):
    """Answer one question from the given hits with a fixed LLM reply; also return its messages."""

    async def run(reply: str, hits: list[RetrievedChunk] = HITS) -> tuple[Answer, list[dict]]:
        import groq

        sent: list[dict[str, str]] = []

        class FakeGroq:
            def __init__(self) -> None:
                self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

            async def create(self, messages: list[dict[str, str]], **_: Any) -> Any:
                sent.extend(messages)
                return SimpleNamespace(
                    choices=[SimpleNamespace(message=SimpleNamespace(content=reply))]
                )

        monkeypatch.setattr(groq, "AsyncGroq", FakeGroq)
        monkeypatch.setattr(pipeline, "_embedder", RecordingEmbedder())
        monkeypatch.setattr(pipeline, "_vector_store", RecordingStore(hits))
        return await pipeline.answer_question("Câu hỏi?", "tenant-a", ["d1", "d2"]), sent

    return run


@pytest.mark.asyncio
async def test_refusal_does_not_call_the_model(ask, monkeypatch) -> None:
    monkeypatch.setattr(pipeline, "rerank", lambda _question, _hits: [hit(-9.0)])

    answer, sent = await ask("Trả lời")

    assert answer == Answer(
        "Tôi không tìm thấy thông tin này trong tài liệu của tổ chức.", [], False
    )
    assert sent == []


@pytest.mark.asyncio
async def test_context_numbers_passages(ask) -> None:
    _, sent = await ask("Trả lời")

    context = sent[-1]["content"]
    assert f"[[1]] [a.pdf, {PATH}, trang 1]\nbốn" in context
    assert "[[2]] [b.pdf, trang 2]\nhai" in context


@pytest.mark.asyncio
async def test_answer_returns_only_cited_passages(ask) -> None:
    answer, _ = await ask("Hai [[2]].")

    assert answer.text == "Hai [[1]]."
    assert answer.citations == [Citation("d2", "b.pdf", 2, "hai", 0)]


@pytest.mark.asyncio
async def test_answer_without_numbers_returns_all_passages(ask) -> None:
    answer, _ = await ask("Trả lời")

    assert answer.text == "Trả lời"
    assert answer.citations == [
        Citation("d1", "a.pdf", 1, "bốn", 0, PATH),
        Citation("d2", "b.pdf", 2, "hai", 0),
    ]


@pytest.mark.asyncio
async def test_excerpt_is_the_whole_passage(ask) -> None:
    text = "x" * 600
    hits = [RetrievedChunk(PageChunk(text, "d1", "a.pdf", 1, 0), 0.9)]

    answer, _ = await ask("Một [[1]].", hits)

    assert answer.citations[0].excerpt == text


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "reply",
    [
        "Không tìm thấy thông tin.",
        "Không tìm thấy thông tin.[[1]][[2]]",
        "Tôi không tìm thấy thông tin này trong các đoạn được cung cấp.",
        "Không tìm thấy thông tin về Nghị định 30.2020 tại TP.HCM [[1]].",
    ],
)
async def test_not_found_reply_has_no_sources(ask, reply) -> None:
    answer, _ = await ask(reply)

    assert answer == Answer(
        "Tôi không tìm thấy thông tin này trong tài liệu của tổ chức.", [], False
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "reply",
    [
        "Không tìm thấy thông tin về phí. Tuy nhiên, đoạn [[2]] nêu thời hạn 5 ngày.",
        "Không tìm thấy thông tin về phí.\n\nThời hạn là 5 ngày [[1]].",
        "Không tìm thấy thông tin về phí, nhưng thời hạn là 5 ngày [[1]].",
        "Không tìm thấy thông tin về phí; thời hạn là 5 ngày [[1]].",
        "Không tìm thấy thông tin về phí, tuy nhiên đoạn [[2]] nêu thời hạn 5 ngày.",
        "Lệ phí không được nêu cụ thể trong tài liệu [[1]].",
        "Tài liệu ghi là không tìm thấy thông tin về phí [[1]].",
        "",
    ],
)
async def test_partial_answer_keeps_its_sources(ask, reply) -> None:
    answer, _ = await ask(reply)

    assert answer.has_source is True
    assert answer.citations
