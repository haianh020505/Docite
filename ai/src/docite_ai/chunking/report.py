"""Chunker for reports: tables are cut between rows, prose follows the general rules."""

from docite_ai.chunking.general import pack_elements
from docite_ai.chunking.tables import chunk_table, read_elements
from docite_ai.chunking.text import Piece


def chunk_report(
    md_pages: list[tuple[int, str]], max_tokens: int, table_target: int
) -> list[Piece]:
    return pack_elements(
        read_elements(md_pages),
        max_tokens,
        lambda element, path: chunk_table(element.table, element.page, path, table_target),
    )
