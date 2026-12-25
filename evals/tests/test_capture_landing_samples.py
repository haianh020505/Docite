import sys
from pathlib import Path

import pytest
from docite_ai.types import Answer, Citation, PageChunk

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

from capture_landing_samples import clean, to_sample

CITED = Citation(
    "t1-d1",
    "luat.pdf",
    25,
    "Điều 34. Tài sản",
    3,
    "Chương II THÀNH LẬP › Điều 34. Tài sản",
)


def _chunk(index, text, page=25):
    return PageChunk(
        text, "t1-d1", "luat.pdf", page, index, page, "Chương II THÀNH LẬP"
    )


def test_clean_joins_wrapped_lines_and_keeps_items_apart():
    text = "Điều 34. Tài sản \n1. Vàng, quyền \nsử dụng đất. \n2. Khác."
    assert clean(text) == "Điều 34. Tài sản\n1. Vàng, quyền sử dụng đất.\n2. Khác."


def test_clean_keeps_four_columns_of_a_table():
    text = (
        "Biểu mẫu số 7\n"
        "| Chỉ tiêu | Đơn vị | Năm 2024 | Kế hoạch _(Theo QĐ)_ | Ước | Năm 2025 (số rà soát) | So |\n"
        '| _Trong đó:_- Tỉnh | " | 1 | 2 | 3 | 4 | 5 |'
    )
    assert clean(text) == (
        "Biểu mẫu số 7\n"
        "| Chỉ tiêu | Năm 2024 | Kế hoạch | Năm 2025 |\n"
        "|---|---|---|---|\n"
        "| Trong đó: - Tỉnh | 1 | 2 | 4 |"
    )


def test_to_sample_takes_the_passage_before_it_on_the_same_page():
    chunks = [
        _chunk(1, "Điều 32", page=24),
        _chunk(2, "Điều 33. Tin"),
        _chunk(3, CITED.excerpt),
    ]
    answer = Answer("Theo Điều\u202f34: **vàng** [[1]].", [CITED], True)
    sample = to_sample("law", "Hỏi?", answer, {"t1-d1": chunks})
    assert sample["answer"] == "Theo Điều\u00a034: vàng [[1]]."
    assert sample["source"] == {
        "book": "law",
        "filename": "luat.pdf",
        "page": 25,
        "heading": "Chương II THÀNH LẬP",
        "passages": ["Điều 33. Tin", "Điều 34. Tài sản"],
        "cited": 1,
    }


@pytest.mark.parametrize(
    ("book", "answer"),
    [
        ("law", Answer("Có [[1]][[2]].", [CITED, CITED], True)),
        ("law", Answer("Không tìm thấy.", [], False)),
        (None, Answer("Có [[1]].", [CITED], True)),
    ],
)
def test_to_sample_refuses_an_unexpected_answer(book, answer):
    with pytest.raises(SystemExit):
        to_sample(book, "Hỏi?", answer, {})
