from pathlib import Path

import pytest

from docite_ai.chunking.detect import detect_doc_type
from docite_ai.chunking.text import read_pages
from tests.chunking.test_text import pdf

# Git-ignored, licensed local corpus (evals/dataset.py pdf_path); may be absent on other machines.
CORPUS = Path(__file__).resolve().parents[3] / "evals" / "datasets" / "pdfs"
T4_DOCS = {"t4-d1", "t4-d2", "t4-d3"}


def test_articles_on_enough_pages_is_legal():
    texts = [f"Điều {n}. Phạm vi điều chỉnh" if n in (1, 4, 7) else "Nội dung" for n in range(10)]
    assert detect_doc_type(read_pages(pdf(texts))) == "legal"


def test_quoted_articles_count_for_detection():
    texts = ["“Điều 14. Nội dung sửa đổi" if n in (2, 5, 8) else "Nội dung" for n in range(10)]
    assert detect_doc_type(read_pages(pdf(texts))) == "legal"


def test_three_article_lines_on_one_page_of_twenty_is_general():
    articles = "<p>Điều 1. Phạm vi</p><p>Điều 2. Đối tượng</p><p>Điều 3. Giải thích</p>"
    assert detect_doc_type(read_pages(pdf([articles] + ["Nội dung"] * 19))) == "general"


def test_landscape_sparse_pages_are_slides():
    assert detect_doc_type(read_pages(pdf(["từ " * 40] * 10, landscape=True))) == "slides"


def test_landscape_dense_pages_are_general():
    assert detect_doc_type(read_pages(pdf(["từ " * 400] * 10, landscape=True))) == "general"


def test_empty_document_is_general():
    assert detect_doc_type([]) == "general"


@pytest.mark.skipif(not CORPUS.exists(), reason="eval corpus not downloaded")
def test_eval_corpus_is_classified_as_measured():
    expected = {"t1-d1": "legal", "t2-d1": "legal"} | {d: "slides" for d in T4_DOCS}
    paths = sorted(CORPUS.glob("*.pdf"))
    actual = {path.stem: detect_doc_type(read_pages(path.read_bytes())) for path in paths}
    assert actual == {path.stem: expected.get(path.stem, "general") for path in paths}
