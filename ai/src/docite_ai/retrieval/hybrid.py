"""docite_ai/retrieval/hybrid.py — exact-word (BM25) search over one organization's chunks."""

import re
import unicodedata

from rank_bm25 import BM25Okapi

from docite_ai.chunking import document_title
from docite_ai.types import PageChunk, RetrievedChunk


def words(text: str) -> list[str]:
    """Split into lowercase syllables, accents kept."""
    return re.findall(r"\w+", unicodedata.normalize("NFC", text).lower())


def search_text(chunk: PageChunk) -> str:
    """Return the text a chunk is matched on: document title, section path, chunk text."""
    return f"{document_title(chunk.filename)} {chunk.section_path}\n{chunk.text}"


class SparseIndex:
    """BM25 index of one tenant's chunks. It never changes: build a new one after a write."""

    def __init__(self, chunks: list[PageChunk]) -> None:
        self._chunks = chunks
        corpus = [words(search_text(chunk)) for chunk in chunks]
        # BM25Okapi divides by the number of chunks and by their average length.
        self._bm25 = BM25Okapi(corpus) if any(corpus) else None

    def search(self, query: str, top_k: int, document_ids: list[str]) -> list[RetrievedChunk]:
        """Return the matching chunks of these documents, best first; score is the BM25 score."""
        if self._bm25 is None:
            return []
        scores = self._bm25.get_scores(words(query))
        allowed = set(document_ids)
        hits = [
            RetrievedChunk(chunk, float(score))
            for chunk, score in zip(self._chunks, scores, strict=True)
            if score > 0 and chunk.document_id in allowed
        ]
        return sorted(hits, key=lambda hit: hit.score, reverse=True)[:top_k]
