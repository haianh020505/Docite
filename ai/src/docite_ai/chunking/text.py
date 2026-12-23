"""Page reading and untruncated e5-small token counting shared by the chunkers."""

import copy
import re
import unicodedata
from bisect import bisect_right
from dataclasses import dataclass
from functools import cache

import pymupdf

from docite_ai.embeddings import embedder

_UPPER = "".join(char for char in map(chr, range(0x1F00)) if char.isupper())
# "Bước 3: …", "BƯỚC 3.", "Step 3 Sign" or a bare "Bước 3", but not "Bước 3 ở trên …" or
# "Bước 3.1". Group 1 is the number. Some old PDFs map ư to ƣ (U+01A3).
STEP_LINE = re.compile(
    r"(?m)^(?:[^\w\n]|_){0,6}(?i:b[ưƣ]ớc|step)[^\S\n]+(\d+)_*"
    rf"(?:[^\S\n]*(?:[:)\-–—]|\.(?!\d)|$)|[^\S\n]+[{_UPPER}])"
)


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


@dataclass(frozen=True)
class Table:
    title: str  # "" if absent
    unit: str  # unit and period lines, joined with "; "; "" if absent
    columns: list[str]
    rows: list[list[str]]


@dataclass(frozen=True)
class Element:
    page: int
    level: int  # heading level; 0 for text and tables
    text: str  # "" for a table
    table: Table | None = None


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


@cache
def _max_piece_chars() -> int:
    """Characters in the longest vocab piece, not counting its word-start ▁."""
    return max(len(piece.removeprefix("▁")) for piece in _tokenizer().get_vocab())


def truncate_to_tokens(text: str, max_tokens: int) -> str:
    """Return the longest character prefix of text that counts at most max_tokens tokens."""
    if count_tokens(text) <= max_tokens:
        return text

    def tokens(end: int) -> int:
        return count_tokens(text[:end])

    # e5's Metaspace pre-tokenizer encodes whitespace-separated words independently, so the
    # count only grows from one word end to the next; inside a word it is not monotonic
    # ("…của ng" and "…của người" both cost 10). Search word ends, then scan the cut word.
    ends = [match.end() for match in re.finditer(r"\s*\S+", text)]
    whole = bisect_right(ends, max_tokens, key=tokens)
    start = ends[whole - 1] if whole else 0
    stop = ends[whole] if whole < len(ends) else len(text)
    # A token covers at most _max_piece_chars() characters, so no longer prefix can fit.
    stop = min(stop, start + (max_tokens - tokens(start)) * _max_piece_chars() + 1)
    # The token covering any character starts at most _max_piece_chars() + 1 characters
    # earlier, so after that many over-budget prefixes in a row no longer prefix fits.
    # Bisect to some fitting prefix, then scan up until such a run: same result as scanning
    # every length, in a few dozen counts.
    best = start + bisect_right(range(start + 1, stop), max_tokens, key=tokens)
    misses = 0
    for end in range(best + 1, stop):
        if tokens(end) <= max_tokens:
            best, misses = end, 0
        elif (misses := misses + 1) > _max_piece_chars():
            break
    return text[:best]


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
