"""Cross-encoder reranking: score each passage together with the question."""

from functools import cache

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


@cache
def reranker() -> TextCrossEncoder:
    """Return the process-wide reranking model; the first call loads it, or downloads it.

    A load that fails is not cached, so the next call tries again.
    """
    name = AI_CONFIG.reranker_model
    if all(m["model"] != name for m in TextCrossEncoder.list_supported_models()):
        TextCrossEncoder.add_custom_model(
            model=name, sources=ModelSource(hf=name), model_file="onnx/model_quint8_avx2.onnx"
        )
    return TextCrossEncoder(name)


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
