"""Cross-encoder reranking: score each passage together with the question."""

import re
from functools import cache
from time import monotonic

from fastembed.common.model_description import ModelSource
from fastembed.rerank.cross_encoder import TextCrossEncoder

from docite_ai.config import AI_CONFIG
from docite_ai.retrieval.hybrid import (
    body_text,
    fold,
    search_text,
    typed_without_accents,
    words,
)
from docite_ai.types import RetrievedChunk

# With passages sorted by length, batches of 4 avoid most padding: 2.0 s against 3.2 s for 12
# passages in one batch.
BATCH_SIZE = 4
# A load that cannot reach the download host takes 18 to 45 s, so it is not tried on every question.
RETRY_SECONDS = 300
_retry_at = 0.0

# Punctuation inside the question, not at its end.
_CLAUSE_BREAK = re.compile(r"[,.;:!?…]\s|\n")


@cache
def reranker() -> TextCrossEncoder:
    """Return the process-wide reranking model; the first call loads it, or downloads it.

    After a failed load, calls fail at once until RETRY_SECONDS have passed.
    """
    global _retry_at
    if monotonic() < _retry_at:
        raise RuntimeError("the reranker failed to load and will be retried later")
    name = AI_CONFIG.reranker_model
    if all(m["model"] != name for m in TextCrossEncoder.list_supported_models()):
        TextCrossEncoder.add_custom_model(
            model=name, sources=ModelSource(hf=name), model_file="onnx/model_quint8_avx2.onnx"
        )
    try:
        return TextCrossEncoder(name)
    except Exception:
        _retry_at = monotonic() + RETRY_SECONDS
        raise


def may_refuse(question: str) -> bool:
    """Tell whether a low score may refuse this question: only when it is one clause.

    A greeting or some context before the question lowers every score, so the threshold would
    refuse questions whose passage was found. The threshold is calibrated on one-clause questions.
    shortcut: a long preamble without punctuation can still cause a false refusal (2 of 37 tried);
    score the question alone if people report it.
    """
    return not _CLAUSE_BREAK.search(question.strip())


def rerank(question: str, hits: list[RetrievedChunk]) -> list[RetrievedChunk]:
    """Return the hits scored by the reranker, best first."""
    if not hits:
        return []
    texts = [search_text(hit.chunk) for hit in hits]
    typed = {word for hit in hits for word in words(body_text(hit.chunk))}
    folded = [fold(text) for text in texts]
    # The model finds little in common between a question without accents and accented text.
    if typed_without_accents(question, typed, {word for text in folded for word in words(text)}):
        texts = folded
    order = sorted(range(len(hits)), key=lambda i: len(texts[i]))
    scores = reranker().rerank(question, [texts[i] for i in order], batch_size=BATCH_SIZE)
    ranked = [
        RetrievedChunk(hits[i].chunk, float(score)) for i, score in zip(order, scores, strict=True)
    ]
    return sorted(ranked, key=lambda hit: hit.score, reverse=True)
