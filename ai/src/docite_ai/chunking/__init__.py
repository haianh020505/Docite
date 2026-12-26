"""docite_ai/chunking — chunk a PDF by document type and build each chunk's embedding header."""

from pathlib import Path

from docite_ai.chunking.detect import detect_doc_type, is_report
from docite_ai.chunking.general import chunk_general, markdown_pages
from docite_ai.chunking.legal import chunk_legal
from docite_ai.chunking.report import chunk_report
from docite_ai.chunking.slides import chunk_slides
from docite_ai.chunking.text import Piece, count_tokens, read_pages, truncate_to_tokens
from docite_ai.config import AI_CONFIG
from docite_ai.types import DocType

PATH_SEPARATOR = " › "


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
        if doc_type is None and is_report(md_pages):
            applied = "report"
        if applied == "report":
            pieces = chunk_report(
                md_pages, AI_CONFIG.general_max_tokens, AI_CONFIG.table_target_tokens
            )
        else:
            pieces = chunk_general(md_pages, AI_CONFIG.general_max_tokens)
    return pieces, len(pages), applied, document_title(filename)


def document_title(filename: str) -> str:
    # PDF metadata titles are unreliable (decks often say "Presentation"); the filename is not.
    return Path(filename).stem.replace("_", " ").replace("-", " ")


def build_header(title: str, section_path: str) -> str:
    """Return "title › path" within header_max_tokens, dropping outer path levels first."""
    levels = section_path.split(PATH_SEPARATOR) if section_path else []
    # The innermost level is the most specific context, so it is never dropped.
    for start in range(len(levels)):
        header = PATH_SEPARATOR.join([title, *levels[start:]])
        if count_tokens(header) <= AI_CONFIG.header_max_tokens:
            return header
    header = PATH_SEPARATOR.join([title, *levels[-1:]])
    return truncate_to_tokens(header, AI_CONFIG.header_max_tokens)
