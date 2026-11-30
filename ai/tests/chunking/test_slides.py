import pytest

from docite_ai.chunking.slides import chunk_slides
from docite_ai.chunking.text import Page, count_tokens, read_pages
from tests.chunking.conftest import pdf

BODY = "Kotlin là ngôn ngữ lập trình hiện đại dùng để viết ứng dụng Android. " * 3  # ~50 tokens


def test_slide_per_page_with_title_path():
    title = "Giới thiệu Kotlin " * 10
    pieces = chunk_slides([Page(1, f"{title}\n{BODY}", True), Page(2, f"Biến\n{BODY}", True)], 448)
    assert [(p.page_number, p.page_end) for p in pieces] == [(1, 1), (2, 2)]
    assert [p.section_path for p in pieces] == [title.strip()[:120], "Biến"]


@pytest.mark.parametrize("number", ["7", "7 / 64", "- 7 -", "7/64"])
def test_slide_path_skips_page_number_lines(number):
    assert chunk_slides([Page(1, f"{number}\nBiến\n{BODY}", True)], 448)[0].section_path == "Biến"
    pieces = chunk_slides([Page(1, f"{number}\n64", True), Page(2, BODY, True)], 448)
    assert [(p.page_number, p.page_end, p.section_path) for p in pieces] == [(1, 2, "")]


def test_short_slide_merges_into_next_page():
    pages = [
        Page(1, f"Mở đầu\n{BODY}", True),
        Page(2, "Agenda", True),
        Page(3, f"Hàm\n{BODY}", True),
    ]
    pieces = chunk_slides(pages, 448)
    assert [(p.page_number, p.page_end, p.section_path) for p in pieces] == [
        (1, 1, "Mở đầu"),
        (2, 3, "Agenda"),
    ]
    assert pieces[1].text.startswith("Agenda") and pieces[1].text.endswith(BODY.strip())


def test_last_short_slide_merges_into_previous():
    pieces = chunk_slides([Page(1, f"Hàm\n{BODY}", True), Page(2, "Cảm ơn", True)], 448)
    assert [(p.page_number, p.page_end, p.section_path) for p in pieces] == [(1, 2, "Hàm")]


def test_slides_skip_blank_pages_without_renumbering():
    pieces = chunk_slides(read_pages(pdf([f"Một {BODY}", "", f"Ba {BODY}"], landscape=True)), 448)
    assert [(p.page_number, p.page_end) for p in pieces] == [(1, 1), (3, 3)]


def test_slides_on_portrait_text_page_splits_within_budget():
    text = BODY * 32
    assert count_tokens(text) >= 1500
    pieces = chunk_slides([Page(1, text.strip(), False)], 448)
    assert len(pieces) > 1 and all(count_tokens(p.text) <= 448 for p in pieces)
    assert [w for p in pieces for w in p.text.split()] == text.split()
