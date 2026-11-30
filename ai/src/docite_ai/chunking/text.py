"""Page reading and untruncated e5-small token counting shared by the chunkers."""

import copy
import re
import unicodedata
from bisect import bisect_right
from dataclasses import dataclass
from functools import cache

import pymupdf

from docite_ai.embeddings import embedder


@dataclass(frozen=True)
class Page:
    number: int
    text: str
    landscape: bool


@dataclass(frozen=True)
class Piece:
    text: str
    page_number: int
    page_end: int
    section_path: str


@cache
def _tokenizer():
    # FastEmbed's tokenizer truncates at 512 and pads; counting needs a copy with both off.
    tokenizer = copy.deepcopy(embedder().model.tokenizer)
    tokenizer.no_truncation()
    tokenizer.no_padding()
    return tokenizer


def count_tokens(text: str) -> int:
    """Count e5-small tokens of text, without special tokens and without truncation."""
    return len(_tokenizer().encode(text, add_special_tokens=False).ids)


def truncate_to_tokens(text: str, max_tokens: int) -> str:
    """Return the longest character prefix of text that counts at most max_tokens tokens."""
    if count_tokens(text) <= max_tokens:
        return text
    # e5's Metaspace pre-tokenizer encodes whitespace-separated words independently, so the
    # count only grows from one word end to the next; inside a word it is not monotonic
    # ("…của ng" and "…của người" both cost 10). Search word ends, then scan the cut word.
    ends = [match.end() for match in re.finditer(r"\s*\S+", text)]
    whole = bisect_right(ends, max_tokens, key=lambda end: count_tokens(text[:end]))
    start = ends[whole - 1] if whole else 0
    stop = ends[whole] if whole < len(ends) else len(text)
    return text[: max(n for n in range(start, stop) if count_tokens(text[:n]) <= max_tokens)]


def read_pages(file_bytes: bytes) -> list[Page]:
    """Return every physical page in order; a blank page keeps its number with empty text."""
    with pymupdf.open(stream=file_bytes, filetype="pdf") as document:
        return [
            Page(
                number=number,
                text=unicodedata.normalize("NFC", page.get_text("text")).strip(),
                landscape=page.rect.width > page.rect.height,
            )
            for number, page in enumerate(document, start=1)
        ]
