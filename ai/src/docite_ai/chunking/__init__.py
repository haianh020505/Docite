"""docite_ai/chunking — chunk a PDF by document type and build each chunk's embedding header."""

import re
from pathlib import Path

from docite_ai.chunking.detect import detect_doc_type, is_report
from docite_ai.chunking.general import chunk_general, markdown_pages
from docite_ai.chunking.legal import chunk_legal
from docite_ai.chunking.procedure import chunk_procedure
from docite_ai.chunking.report import chunk_report
from docite_ai.chunking.slides import chunk_slides
from docite_ai.chunking.text import Piece, count_tokens, read_pages, truncate_to_tokens
from docite_ai.config import AI_CONFIG
from docite_ai.types import DocType

PATH_SEPARATOR = " › "
STEP_RANGE = re.compile(r"Bước \d+(?:–\d+)?")


def chunk_document(
    file_bytes: bytes, filename: str, doc_type: DocType | None
) -> tuple[list[Piece], int, DocType, str]:
    """Return (pieces, page count, applied type, title); doc_type None means auto-detect."""
    pages = read_pages(file_bytes)
    applied = doc_type or detect_doc_type(pages)
    # Budgets are read per call, not at import, so the eval can change them at runtime.
    if applied == "legal":
        pieces = chunk_legal(pages, AI_CONFIG.legal_max_tokens)
    elif applied == "slides":
        pieces = chunk_slides(pages, AI_CONFIG.slides_max_tokens)
    else:
        md_pages = markdown_pages(file_bytes)
        if doc_type is None and applied == "general" and is_report(md_pages):
            applied = "report"
        prose, table = AI_CONFIG.general_max_tokens, AI_CONFIG.table_target_tokens
        if applied == "procedure":
            pieces = chunk_procedure(md_pages, AI_CONFIG.procedure_max_tokens, prose, table)
        elif applied == "report":
            pieces = chunk_report(md_pages, prose, table)
        else:
            pieces = chunk_general(md_pages, prose)
    # PDF metadata titles are unreliable (decks often say "Presentation"); the filename is not.
    title = Path(filename).stem.replace("_", " ").replace("-", " ")
    return pieces, len(pages), applied, title


def build_header(title: str, section_path: str) -> str:
    """Return "title › path" within header_max_tokens, dropping outer path levels first."""
    levels = section_path.split(PATH_SEPARATOR) if section_path else []
    if levels and STEP_RANGE.fullmatch(levels[-1]):
        # "Bước 4–7" says nothing without its procedure: the two are one level. The title is
        # shortened first, then the procedure name, never the range.
        steps, name = levels.pop(), levels.pop() if levels else ""
        room = AI_CONFIG.header_max_tokens - count_tokens(PATH_SEPARATOR + steps)
        name = truncate_to_tokens(name, room).rstrip()
        levels.append(PATH_SEPARATOR.join(filter(None, [name, steps])))
        room = AI_CONFIG.header_max_tokens - count_tokens(PATH_SEPARATOR + levels[-1])
        title = truncate_to_tokens(title, max(room, 0)).rstrip()
    # The innermost level is the most specific context, so it is never dropped.
    for start in range(len(levels)):
        header = PATH_SEPARATOR.join(filter(None, [title, *levels[start:]]))
        if count_tokens(header) <= AI_CONFIG.header_max_tokens:
            return header
    header = PATH_SEPARATOR.join([title, *levels[-1:]])
    return truncate_to_tokens(header, AI_CONFIG.header_max_tokens)
