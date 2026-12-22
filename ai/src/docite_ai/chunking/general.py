"""Generic recursive splitter and the chunker for documents that are neither legal nor slides."""

import re
import unicodedata
from bisect import bisect_right
from collections.abc import Callable, Iterable, Iterator
from itertools import accumulate, pairwise

import pymupdf
import pymupdf4llm

from docite_ai.chunking.text import Element, Piece, count_tokens, truncate_to_tokens

# Coarsest first: line break, sentence end, any whitespace. Each cut falls just after the match.
BOUNDARIES = [re.compile(r"\n"), re.compile(r"(?<=[.!?…])\s+"), re.compile(r"\s+")]
HEADING = re.compile(r"(#+)\s+(.*)")
# pymupdf4llm markup that is not text: bold/underline markers, picture-text comments and a
# leading blockquote "> " (a bare ">5tr" is text). Table-cell <br> becomes a space.
MARKUP = re.compile(r"\*\*|__|<!--.*?-->|^>(?: |$)")


def split_text(text: str, max_tokens: int) -> list[str]:
    """Split text into stripped slices of at most max_tokens tokens, keeping every word."""
    spans = _spans(text, 0, len(text), max_tokens, BOUNDARIES)
    return [part for start, end in spans if (part := text[start:end].strip())]


def split_units(
    units: list[tuple[int, str]],
    separator: str,
    max_tokens: int,
    boundaries: list[re.Pattern[str]] = BOUNDARIES,
) -> list[tuple[str, int, int]]:
    """Join (page, text) units, split like split_text; each part gets its first and last page."""
    text = separator.join(unit for _, unit in units)
    # Parts are slices of text: their first and last characters locate their pages.
    unit_ends = list(accumulate(len(unit) + len(separator) for _, unit in units))
    parts = []
    for start, end in _spans(text, 0, len(text), max_tokens, boundaries):
        if part := text[start:end].strip():
            at = text.index(part, start)
            first = units[bisect_right(unit_ends, at)][0]
            last = units[bisect_right(unit_ends, at + len(part) - 1)][0]
            parts.append((part, first, last))
    return parts


def _spans(
    text: str, start: int, end: int, max_tokens: int, boundaries: list[re.Pattern[str]]
) -> list[tuple[int, int]]:
    """Partition text[start:end] into spans that fit, cutting at the coarsest boundary first."""
    if count_tokens(text[start:end].strip()) <= max_tokens:
        return [(start, end)]
    if not boundaries:
        spans = []
        while start < end:
            # max(…, 1) always advances, even if no single character fits the budget.
            cut = start + max(len(truncate_to_tokens(text[start:end], max_tokens)), 1)
            spans.append((start, cut))
            start = cut
        return spans
    bounds = [start, *(m.end() for m in boundaries[0].finditer(text, start, end)), end]
    spans = [
        span
        for a, b in pairwise(bounds)
        if a < b
        for span in _spans(text, a, b, max_tokens, boundaries[1:])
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


def plain(line: str) -> str:
    """Return a markdown line without heading marks and pymupdf4llm markup."""
    heading = HEADING.match(line)
    return MARKUP.sub("", (heading[2] if heading else line).replace("<br>", " ")).strip()


def blocks(markdown: str) -> Iterator[tuple[int, str]]:
    """Yield (heading level, or 0 for a body block, text without markdown markers)."""
    lines: list[str] = []
    for line in [*markdown.splitlines(), ""]:
        heading = HEADING.match(line)
        text = plain(line)
        if heading or not text:
            if lines:
                yield 0, "\n".join(lines)
            lines = []
            if heading and text:
                yield len(heading[1]), text
        else:
            lines.append(text)


def push_heading(headings: list[tuple[int, str]], level: int, text: str) -> None:
    """Close the headings at this level or deeper, then open this one."""
    while headings and headings[-1][0] >= level:
        headings.pop()
    headings.append((level, text))


def join_path(headings: list[tuple[int, str]]) -> str:
    return " › ".join(heading for _, heading in headings)


def pack_elements(
    elements: Iterable[Element],
    max_tokens: int,
    on_table: Callable[[Element, str], list[Piece]] | None = None,
    headings: list[tuple[int, str]] | None = None,
) -> list[Piece]:
    """Start a chunk at every heading and pack the blocks under it up to max_tokens.

    on_table chunks a table under its section path. headings are the enclosing (level, text),
    outer → inner; the list is updated in place.
    """
    pieces: list[Piece] = []
    headings = [] if headings is None else headings
    draft: list[tuple[int, str, bool]] = []  # (page, text, is body) of the chunk being built

    def flush() -> None:
        units = [(page, unit) for page, unit, _ in draft]
        for part, first, last in split_units(units, "\n\n", max_tokens):
            pieces.append(Piece(part, first, last, join_path(headings)))
        draft.clear()

    for element in elements:
        page, level, text = element.page, element.level, element.text
        has_body = any(is_body for *_, is_body in draft)
        if element.table:
            if has_body:
                flush()
            # Headings directly above a table live on in its section path; one that a later
            # heading of the same level pushed out joins the next chunk instead.
            draft[:] = [unit for unit in draft if unit[1] not in (text for _, text in headings)]
            pieces += on_table(element, join_path(headings))
            continue
        if level:
            # A heading with no body yet stays in the draft and joins the next chunk.
            if has_body:
                flush()
            push_heading(headings, level, text)
        elif has_body:
            candidate = "\n\n".join([*(unit for _, unit, _ in draft), text])
            if count_tokens(candidate) > max_tokens:
                flush()
        draft.append((page, text, not level))
    if draft:
        flush()
    return pieces


def chunk_general(md_pages: list[tuple[int, str]], max_tokens: int) -> list[Piece]:
    """Start a chunk at every heading; a table is a text block like any other."""
    elements = (
        Element(page, level, text)
        for page, markdown in md_pages
        for level, text in blocks(markdown)
    )
    return pack_elements(elements, max_tokens)
