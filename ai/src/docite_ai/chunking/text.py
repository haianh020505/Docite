"""Page reading and untruncated e5-small token counting shared by the chunkers."""

import copy
import unicodedata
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
    fits, too_long = 0, len(text)  # text[:fits] fits, text[:too_long] does not
    while too_long - fits > 1:
        middle = (fits + too_long) // 2
        if count_tokens(text[:middle]) <= max_tokens:
            fits = middle
        else:
            too_long = middle
    return text[:fits]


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
