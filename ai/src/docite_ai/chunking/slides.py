"""Chunker for slide decks: one piece per page."""

from docite_ai.chunking.general import split_units
from docite_ai.chunking.text import Page, Piece, count_tokens

MIN_PAGE_TOKENS = 40
MAX_PATH_LINE = 120


def chunk_slides(pages: list[Page], max_tokens: int) -> list[Piece]:
    """One piece per non-blank page; a page under MIN_PAGE_TOKENS merges into the next one."""
    groups: list[list[Page]] = []
    short: list[Page] = []  # pages waiting to merge into the next non-blank page
    for page in pages:
        if page.text:
            short.append(page)
            if count_tokens(page.text) >= MIN_PAGE_TOKENS:
                groups.append(short)
                short = []
    if short and groups:
        groups[-1] += short  # short last pages merge into the previous piece
    elif short:
        groups.append(short)
    titles = {
        page.number: page.text.splitlines()[0].strip()[:MAX_PATH_LINE]
        for page in pages
        if page.text
    }
    return [
        Piece(text, first, last, titles[first])
        for group in groups
        for text, first, last in split_units(
            [(p.number, p.text) for p in group], "\n\n", max_tokens
        )
    ]
