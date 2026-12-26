"""docite_ai/retrieval/hybrid.py — exact-word (BM25) search and its fusion with vector search."""

import re
import unicodedata
from collections import Counter
from collections.abc import Collection
from functools import cached_property

from rank_bm25 import BM25Okapi

from docite_ai.chunking import document_title
from docite_ai.types import PageChunk, RetrievedChunk

# The usual constant of Reciprocal Rank Fusion: it keeps one first place from deciding alone.
RRF_K = 60


def words(text: str) -> list[str]:
    """Split into lowercase syllables, accents kept."""
    return re.findall(r"\w+", unicodedata.normalize("NFC", text).lower())


def fold(text: str) -> str:
    """Drop Vietnamese accents: "Điều khoản" becomes "Dieu khoan"."""
    # đ is a letter of its own, not d plus a mark, so NFD leaves it alone.
    decomposed = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def typed_without_accents(question: str, typed: Collection[str], folded: Collection[str]) -> bool:
    """Tell whether a question is Vietnamese typed without accents.

    typed and folded are the words of the searched text, with and without accents. An English
    question also has no accents, but its words are found as typed or not at all. Leave file
    names out of typed: they often have no accents themselves.
    shortcut: a syllable that some text also spells without accents counts as typed, so a question
    made only of such syllables is missed; compare word frequencies if people report it.
    """
    return fold(question) == question and any(
        word in folded and word not in typed for word in words(question)
    )


def body_text(chunk: PageChunk) -> str:
    """Return the text a chunk has inside the document: section path and chunk text."""
    return f"{chunk.section_path}\n{chunk.text}"


def search_text(chunk: PageChunk) -> str:
    """Return the text a chunk is matched on: document title, section path, chunk text."""
    return f"{document_title(chunk.filename)} {body_text(chunk)}"


class SparseIndex:
    """BM25 index of one tenant's chunks. It never changes: build a new one after a write."""

    def __init__(self, chunks: list[PageChunk]) -> None:
        self._chunks = chunks
        corpus = [words(search_text(chunk)) for chunk in chunks]
        # BM25Okapi divides by the number of chunks and by their average length.
        self._typed = BM25Okapi(corpus) if any(corpus) else None

    # Both properties are needed only for a question without accents, so they are built then.
    @cached_property
    def _body_words(self) -> set[str]:
        return {word for chunk in self._chunks for word in words(body_text(chunk))}

    @cached_property
    def _folded(self) -> BM25Okapi:
        return BM25Okapi([words(fold(search_text(chunk))) for chunk in self._chunks])

    def search(self, query: str, top_k: int, document_ids: list[str]) -> list[RetrievedChunk]:
        """Return the matching chunks of these documents, best first; score is the BM25 score."""
        if self._typed is None:
            return []
        bm25 = self._typed
        # The first test is repeated inside typed_without_accents; here it avoids building both.
        if fold(query) == query and typed_without_accents(
            query, self._body_words, self._folded.idf
        ):
            bm25 = self._folded
        scores = bm25.get_scores(words(query))
        allowed = set(document_ids)
        hits = [
            RetrievedChunk(chunk, float(score))
            for chunk, score in zip(self._chunks, scores, strict=True)
            if score > 0 and chunk.document_id in allowed
        ]
        return sorted(hits, key=lambda hit: hit.score, reverse=True)[:top_k]


def fuse(
    dense: list[RetrievedChunk], sparse: list[RetrievedChunk], top_k: int
) -> list[RetrievedChunk]:
    """Merge two best-first lists by Reciprocal Rank Fusion; score is the RRF score."""
    chunks: dict[tuple[str, int], PageChunk] = {}
    scores = Counter[tuple[str, int]]()
    for hits in (dense, sparse):
        for rank, hit in enumerate(hits, start=1):
            key = (hit.chunk.document_id, hit.chunk.chunk_index)
            chunks.setdefault(key, hit.chunk)
            scores[key] += 1 / (RRF_K + rank)
    # most_common keeps insertion order on ties, so the vector search wins them.
    return [RetrievedChunk(chunks[key], score) for key, score in scores.most_common(top_k)]
