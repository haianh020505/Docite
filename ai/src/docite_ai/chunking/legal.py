"""Chunker for legal texts: one piece per Điều or amendment item."""

import re
from collections.abc import Iterator

from docite_ai.chunking.general import BOUNDARIES, split_units
from docite_ai.chunking.text import Page, Piece

# Unquoted only: a quoted “Điều N. inside an amendment item is content, not a boundary.
# A bare "Điều N." line is a cross-reference wrapped onto its own line, so a title must follow.
ARTICLE = re.compile(
    r"\s*(?:(?:Điều|ĐIỀU)\s+\d+[a-zđ]?\s*[.:]\s*\S|\d+\.\s+(?:Sửa đổi|Bổ sung|Bãi bỏ|Thay thế))"
)
HEADING = re.compile(
    r"\s*(?:(?P<chapter>Chương|CHƯƠNG)\s+[IVXLC\d]+|(?:Mục|MỤC)\s+\d+)(?P<rest>.*)"
)
# An oversized segment splits before Khoản lines first, then like split_text.
CLAUSE_SPLITS = [re.compile(r"\n(?=\s*\d+\.\s)"), *BOUNDARIES]
MAX_PATH_LINE = 120


def chunk_legal(pages: list[Page], max_tokens: int) -> list[Piece]:
    """One piece per Điều or amendment item if it fits; Chương and Mục lines set the path."""
    return [
        Piece(text, first, last, " › ".join(filter(None, path)))
        for path, lines in _segments(pages)
        for text, first, last in split_units(lines, "\n", max_tokens, CLAUSE_SPLITS)
    ]


def _segments(pages: list[Page]) -> Iterator[tuple[list[str], list[tuple[int, str]]]]:
    """Yield ([Chương, Mục, boundary line], (page, line) list) for each segment, in order."""
    heads = ["", ""]  # current Chương and Mục line, each with its title line appended
    awaiting: int | None = None  # index in heads of a heading whose title line has not come
    article = ""  # the segment's Điều or amendment item line; empty before the first one
    lines: list[tuple[int, str]] = []
    has_body = False  # heading lines alone do not close a segment: they open the next one
    for page in pages:
        for line in page.text.splitlines():
            stripped = line.strip()
            boundary = ARTICLE.match(line)
            heading = None if boundary else HEADING.match(line)
            if heading and any(char.islower() for char in heading["rest"]):
                heading = None  # a wrapped cross-reference such as "Mục 2 Chương này."
            if (boundary or heading) and has_body:
                yield [*heads, article], lines
                lines, article, has_body = [], "", False
            if boundary:
                article, has_body, awaiting = stripped[:MAX_PATH_LINE], True, None
            elif heading and heading["chapter"]:
                heads, awaiting = [stripped, ""], 0
            elif heading:
                heads[1], awaiting = stripped, 1
            elif stripped and awaiting is not None:
                heads[awaiting] += f" {stripped}"
                awaiting = None
            elif stripped:
                has_body = True
            lines.append((page.number, line))
    yield [*heads, article], lines
