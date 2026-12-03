import unicodedata

import pytest

from docite_ai.chunking.general import chunk_general, markdown_pages, split_text
from docite_ai.chunking.text import count_tokens
from tests.chunking.conftest import pdf

SENTENCE = "Người lao động có quyền làm việc, tự do lựa chọn việc làm và nghề nghiệp. "
RUN_ON = " ".join(["quyền và nghĩa vụ của người lao động"] * 30)
PARAGRAPH = SENTENCE * 60 + RUN_ON + ". " + SENTENCE * 40


def test_split_text_never_exceeds_budget_and_loses_no_words():
    assert count_tokens(PARAGRAPH) >= 2000 and "\n" not in PARAGRAPH
    parts = split_text(PARAGRAPH, 100)
    assert all(count_tokens(part) <= 100 for part in parts)
    assert " ".join(parts).split() == PARAGRAPH.split()


def test_split_text_cuts_an_unbreakable_token_run():
    text = ("Nghĩavụ" * 90)[:600]
    parts = split_text(text, 50)
    assert len(parts) > 1 and "".join(parts) == text
    assert all(count_tokens(part) <= 50 for part in parts)


def test_heading_starts_new_chunk_and_sets_path():
    pieces = chunk_general([(1, "# A\n\npara\n\n## B\n\npara2")], 448)
    assert [p.section_path for p in pieces] == ["A", "A › B"]
    assert [p.text for p in pieces] == ["A\n\npara", "B\n\npara2"]


def test_heading_without_body_joins_next_chunk():
    pieces = chunk_general([(1, "# A\n\n## B\n\ntext")], 448)
    assert len(pieces) == 1
    assert pieces[0].section_path == "A › B" and pieces[0].text.startswith("A")


def test_chunk_spanning_pages_records_first_and_last_page():
    pieces = chunk_general([(1, "# A\n\nmột"), (2, ""), (3, "hai")], 448)
    assert [(p.page_number, p.page_end, p.text) for p in pieces] == [(1, 3, "A\n\nmột\n\nhai")]


def test_markdown_markers_are_stripped_from_stored_text():
    pieces = chunk_general([(1, "## **Tiêu đề** \n\nmột **đậm** và __gạch__ chữ")], 448)
    assert [(p.text, p.section_path) for p in pieces] == [
        ("Tiêu đề\n\nmột đậm và gạch chữ", "Tiêu đề")
    ]


def test_pymupdf4llm_markup_is_stripped_from_stored_text():
    markdown = (
        "<!-- Start of picture text -->\nmột<br>hai\n<!-- End of picture text -->\n\n"
        "> trích _dẫn_\n>\n>5tr"
    )
    pieces = chunk_general([(1, markdown)], 448)
    # A bare ">" line is an empty quote line; ">5tr" and _italic_ are kept as text.
    assert [p.text for p in pieces] == ["một hai\n\ntrích _dẫn_\n\n>5tr"]


@pytest.mark.parametrize("max_tokens", [448, 256])
def test_general_chunks_respect_budget_on_448_and_256(max_tokens):
    pages = [
        (1, "# Chương 1\n\n" + "\n\n".join([SENTENCE * 3] * 8)),
        (2, ""),
        (3, "## **Mục 1.1**\n\n" + PARAGRAPH + "\n\n### Tiểu mục\n\n## Mục 1.2\n\n" + SENTENCE),
    ]
    pieces = chunk_general(pages, max_tokens)
    assert all(count_tokens(p.text) <= max_tokens for p in pieces)
    words = [w for _, md in pages for w in md.replace("**", "").split() if w.strip("#")]
    assert [w for p in pieces for w in p.text.split()] == words
    assert [p.section_path for p in pieces][-1] == "Chương 1 › Mục 1.2"
    assert all(p.page_number <= p.page_end for p in pieces)


def test_markdown_pages_keep_physical_numbers_and_nfc():
    pages = markdown_pages(pdf([unicodedata.normalize("NFD", "Tiếng"), "", "ba"]))
    assert [number for number, _ in pages] == [1, 2, 3]
    assert unicodedata.normalize("NFC", "Tiếng") in pages[0][1]
    assert pages[1][1].strip() == "" and "ba" in pages[2][1]
