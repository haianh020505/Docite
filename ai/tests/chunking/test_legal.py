from pathlib import Path

import pytest

from docite_ai.chunking.legal import chunk_legal
from docite_ai.chunking.text import Page, count_tokens, read_pages

# Git-ignored, licensed local corpus (evals/dataset.py pdf_path); may be absent on other machines.
CORPUS = Path(__file__).resolve().parents[3] / "evals" / "datasets" / "pdfs"
LAW, AMENDMENT = CORPUS / "t1-d1.pdf", CORPUS / "t2-d1.pdf"
SENTENCE = "Người lao động có quyền làm việc, tự do lựa chọn việc làm và nghề nghiệp. "
CLAUSES = "\n".join(f"{n}. {SENTENCE * 13}" for n in (1, 2, 3))  # ~250 tokens each


def pages(*texts: str) -> list[Page]:
    return [Page(number, text, False) for number, text in enumerate(texts, start=1)]


def test_each_article_is_one_chunk_with_chapter_path():
    law = (
        "Chương I\nQUY ĐỊNH CHUNG\nĐiều 1. Phạm vi\nLuật này quy định.\nĐiều 2. Đối tượng\nCơ quan."
    )
    pieces = chunk_legal(pages(law), 448)
    assert [p.section_path for p in pieces] == [
        "Chương I QUY ĐỊNH CHUNG › Điều 1. Phạm vi",
        "Chương I QUY ĐỊNH CHUNG › Điều 2. Đối tượng",
    ]
    assert pieces[1].text == "Điều 2. Đối tượng\nCơ quan."


def test_long_article_splits_at_clauses_and_keeps_path():
    pieces = chunk_legal(pages(f"Điều 5. Quyền\n{CLAUSES}"), 448)
    assert len(pieces) >= 2 and all(count_tokens(p.text) <= 448 for p in pieces)
    assert {p.section_path for p in pieces} == {"Điều 5. Quyền"}
    assert [p.text[:3] for p in pieces[1:]] == ["2. ", "3. "]


def test_amendment_item_keeps_quoted_article_inside():
    law = (
        "Điều 1. Sửa đổi, bổ sung một số điều của Bộ luật\n"
        "1. Sửa đổi, bổ sung Điều 14 như sau:\n“Điều 14. Nội dung\n1. Khoản mới.”\n"
        "2. Bãi bỏ Điều 20."
    )
    pieces = chunk_legal(pages(law), 448)
    assert [p.section_path for p in pieces] == [
        "Điều 1. Sửa đổi, bổ sung một số điều của Bộ luật",
        "1. Sửa đổi, bổ sung Điều 14 như sau:",
        "2. Bãi bỏ Điều 20.",
    ]
    assert "“Điều 14." in pieces[1].text and pieces[2].text == "2. Bãi bỏ Điều 20."


def test_preamble_before_first_article_is_its_own_piece():
    pieces = chunk_legal(
        pages("LUẬT DOANH NGHIỆP\nCăn cứ Hiến pháp;\nĐiều 1. Phạm vi\nNội dung."), 448
    )
    assert [(p.text, p.section_path) for p in pieces] == [
        ("LUẬT DOANH NGHIỆP\nCăn cứ Hiến pháp;", ""),
        ("Điều 1. Phạm vi\nNội dung.", "Điều 1. Phạm vi"),
    ]


def test_article_spanning_pages_records_page_end():
    pieces = chunk_legal(pages("Điều 1. Phạm vi\nmột", "", "hai\nĐiều 2. Đối tượng\nba"), 448)
    assert [(p.page_number, p.page_end) for p in pieces] == [(1, 3), (3, 3)]


def test_legal_without_boundaries_still_chunks_within_budget():
    pieces = chunk_legal(pages(SENTENCE * 90), 448)
    assert len(pieces) >= 1 and all(count_tokens(p.text) <= 448 for p in pieces)


def test_legal_pieces_keep_every_word_across_pages():
    law = pages(
        "LUẬT\nCăn cứ Hiến pháp;\nChương I\nQUY ĐỊNH CHUNG\nĐiều 1. Phạm vi\nmột",
        "",
        f"hai\nMục 1\nCÔNG TY\nĐiều 2. Quyền\n{CLAUSES}\nChương II\nĐiều 3. Sửa đổi",
        "1. Sửa đổi, bổ sung Điều 14 như sau:\n“Điều 14. Nội dung”\n2. Bãi bỏ Điều 20.",
    )
    pieces = chunk_legal(law, 448)
    assert [w for p in pieces for w in p.text.split()] == [w for p in law for w in p.text.split()]
    assert pieces[2].section_path == "Chương I QUY ĐỊNH CHUNG › Mục 1 CÔNG TY › Điều 2. Quyền"
    assert pieces[-3].section_path == "Chương II › Điều 3. Sửa đổi"


@pytest.mark.skipif(not (LAW.exists() and AMENDMENT.exists()), reason="eval corpus not downloaded")
def test_corpus_legal_documents_chunk_by_article():
    law = chunk_legal(read_pages(LAW.read_bytes()), 448)
    assert len(law) >= 218 and all(count_tokens(p.text) <= 448 for p in law)
    amendment = chunk_legal(read_pages(AMENDMENT.read_bytes()), 448)
    assert not any(p.section_path.startswith("“Điều") for p in amendment)
