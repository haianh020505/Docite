"""The reranker scores fused hits; the real model is never loaded here."""

from typing import Any

import pytest
from fastembed.rerank.cross_encoder import TextCrossEncoder

from docite_ai.config import AIConfig
from docite_ai.retrieval import rerank as module
from docite_ai.retrieval.hybrid import fold, search_text
from docite_ai.retrieval.rerank import rerank
from docite_ai.types import PageChunk, RetrievedChunk


class FakeEncoder:
    """Scores a document by its length."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, list[str], int]] = []

    def rerank(self, query: str, documents: list[str], batch_size: int) -> Any:
        self.calls.append((query, list(documents), batch_size))
        return iter([float(len(d)) for d in documents])


@pytest.fixture
def encoder(monkeypatch) -> FakeEncoder:
    fake = FakeEncoder()
    monkeypatch.setattr(module, "reranker", lambda: fake)
    return fake


def hits(*texts: str, filename: str = "a.pdf") -> list[RetrievedChunk]:
    return [
        RetrievedChunk(PageChunk(text, "d1", filename, 1, index, 1, "Điều 1"), 0.5)
        for index, text in enumerate(texts)
    ]


def test_rerank_sorts_by_score_and_keeps_chunks(encoder) -> None:
    ranked = rerank("câu hỏi", hits("x", "x" * 30, "x" * 10))

    assert [(h.chunk.chunk_index, len(h.chunk.text)) for h in ranked] == [(1, 30), (2, 10), (0, 1)]
    assert [h.score for h in ranked] == [float(len(search_text(h.chunk))) for h in ranked]


def test_rerank_reads_title_section_and_text(encoder) -> None:
    given = hits("x", "x" * 30, "x" * 10)
    rerank("câu hỏi", given)

    texts = [search_text(given[i].chunk) for i in (0, 2, 1)]  # shortest first
    assert encoder.calls == [("câu hỏi", texts, 4)]


@pytest.mark.parametrize("question, folded", [("thoi han nop", True), ("Thời hạn nộp", False)])
def test_unaccented_question_scores_folded_passages(encoder, question, folded) -> None:
    # The file name has no accents either, and must not hide that the question has none.
    [given] = hits("Thời hạn nộp", filename="thoi-han-nop.pdf")
    [ranked] = rerank(question, [given])

    text = search_text(given.chunk)
    assert encoder.calls[0][1] == [fold(text) if folded else text]
    assert ranked.chunk == given.chunk  # the answer still quotes the accented text


def test_rerank_without_hits_does_not_load_the_model(monkeypatch) -> None:
    monkeypatch.setattr(module, "reranker", lambda: pytest.fail("the model was loaded"))
    assert rerank("q", []) == []


def test_failed_load_can_be_retried(monkeypatch) -> None:
    failures = [OSError("offline")]

    def load(self, name: str) -> None:
        if failures:
            raise failures.pop()

    monkeypatch.setattr(TextCrossEncoder, "__init__", load)
    module.reranker.cache_clear()
    try:
        with pytest.raises(OSError, match="offline"):
            module.reranker()
        assert isinstance(module.reranker(), TextCrossEncoder)
    finally:
        module.reranker.cache_clear()


def test_reranker_model_ignores_environment(monkeypatch) -> None:
    monkeypatch.setenv("RERANKER_MODEL", "jinaai/jina-reranker-v2-base-multilingual")
    assert AIConfig().reranker_model == "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1"
