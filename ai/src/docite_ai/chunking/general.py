"""Generic recursive splitter and the chunker for documents that are neither legal nor slides."""

import re
import unicodedata
from bisect import bisect_right
from collections.abc import Iterator
from itertools import accumulate, pairwise

import pymupdf
import pymupdf4llm

from docite_ai.chunking.text import Piece, count_tokens, truncate_to_tokens

# Coarsest first: line break, sentence end, any whitespace. Each cut falls just after the match.
BOUNDARIES = [re.compile(r"\n"), re.compile(r"(?<=[.!?…])\s+"), re.compile(r"\s+")]
HEADING = re.compile(r"(#+)\s+(.*)")
EMPHASIS = re.compile(r"\*\*|__")


def split_text(text: str, max_tokens: int) -> list[str]:
    """Split text into stripped slices of at most max_tokens tokens, keeping every word."""
    parts = (text[start:end].strip() for start, end in _spans(text, 0, len(text), max_tokens, 0))
    return [part for part in parts if part]


def _spans(text: str, start: int, end: int, max_tokens: int, level: int) -> list[tuple[int, int]]:
    """Partition text[start:end] into spans that fit, cutting at the coarsest boundary."""
    if count_tokens(text[start:end].strip()) <= max_tokens:
        return [(start, end)]
    if level == len(BOUNDARIES):
        spans = []
        while start < end:
            # max(…, 1) always advances, even if no single character fits the budget.
            cut = start + max(len(truncate_to_tokens(text[start:end], max_tokens)), 1)
            spans.append((start, cut))
            start = cut
        return spans
    bounds = [start, *(m.end() for m in BOUNDARIES[level].finditer(text, start, end)), end]
    spans = [
        span
        for a, b in pairwise(bounds)
        if a < b
        for span in _spans(text, a, b, max_tokens, level + 1)
    ]
    packed = spans[:1]
    for a, b in spans[1:]:
        if count_tokens(text[packed[-1][0] : b].strip()) <= max_tokens:
            packed[-1] = (packed[-1][0], b)
        else:
            packed.append((a, b))
    return packed


def markdown_pages(file_bytes: bytes) -> list[tuple[int, str]]:
    """Return (physical page number, NFC markdown) for every page; a blank page keeps its number."""
    with pymupdf.open(stream=file_bytes, filetype="pdf") as document:
        chunks = pymupdf4llm.to_markdown(document, page_chunks=True, use_ocr=False)
    return [
        (chunk["metadata"]["page_number"], unicodedata.normalize("NFC", chunk["text"]))
        for chunk in chunks
    ]


def _blocks(markdown: str) -> Iterator[tuple[int, str]]:
    """Yield (heading level, or 0 for a body block, text without markdown markers)."""
    lines: list[str] = []
    for line in [*markdown.splitlines(), ""]:
        heading = HEADING.match(line)
        text = EMPHASIS.sub("", heading[2] if heading else line).strip()
        if heading or not text:
            if lines:
                yield 0, "\n".join(lines)
            lines = []
            if heading and text:
                yield len(heading[1]), text
        else:
            lines.append(text)


def chunk_general(md_pages: list[tuple[int, str]], max_tokens: int) -> list[Piece]:
    """Start a chunk at every heading and pack the blocks under it up to max_tokens."""
    pieces: list[Piece] = []
    headings: list[tuple[int, str]] = []  # enclosing (level, text), outer → inner
    draft: list[tuple[int, str, bool]] = []  # (page, text, is body) of the chunk being built

    def flush() -> None:
        text = "\n\n".join(unit for _, unit, _ in draft)
        path = " › ".join(heading for _, heading in headings)
        # Parts are slices of text: their first and last characters locate their pages.
        unit_ends = list(accumulate(len(unit) + 2 for _, unit, _ in draft))
        position = 0
        for part in split_text(text, max_tokens):
            start = text.index(part, position)
            position = start + len(part)
            first = draft[bisect_right(unit_ends, start)][0]
            last = draft[bisect_right(unit_ends, position - 1)][0]
            pieces.append(Piece(part, first, last, path))
        draft.clear()

    for page, markdown in md_pages:
        for level, text in _blocks(markdown):
            has_body = any(is_body for *_, is_body in draft)
            if level:
                # A heading with no body yet stays in the draft and joins the next chunk.
                if has_body:
                    flush()
                while headings and headings[-1][0] >= level:
                    headings.pop()
                headings.append((level, text))
            elif has_body:
                candidate = "\n\n".join([*(unit for _, unit, _ in draft), text])
                if count_tokens(candidate) > max_tokens:
                    flush()
            draft.append((page, text, not level))
    if draft:
        flush()
    return pieces
