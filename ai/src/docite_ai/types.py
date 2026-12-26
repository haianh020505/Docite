"""docite_ai/types.py — Shared type definitions for the AI pipeline."""

from dataclasses import dataclass, field
from typing import Literal

DocType = Literal["legal", "report", "slides", "general"]


@dataclass
class PageChunk:
    """A text chunk with its source metadata."""

    text: str
    document_id: str
    filename: str
    page_number: int
    chunk_index: int
    page_end: int = 0
    section_path: str = ""

    def __post_init__(self) -> None:
        # A chunk spans at least its first page; 0 means "not given" (chunker 1, old callers).
        self.page_end = max(self.page_end, self.page_number)


@dataclass
class RetrievedChunk:
    """A chunk with the score of the step that returned it: cosine, BM25, RRF or reranker."""

    chunk: PageChunk
    score: float


@dataclass
class Citation:
    """A source citation attached to an answer."""

    document_id: str
    filename: str
    page_number: int
    excerpt: str  # the whole chunk text
    chunk_index: int
    section_path: str = ""


@dataclass
class Answer:
    """The final answer produced by the pipeline."""

    text: str
    citations: list[Citation] = field(default_factory=list)
    has_source: bool = True
