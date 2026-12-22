import re

import pytest

from docite_ai.chunking.general import chunk_general
from docite_ai.chunking.procedure import STEP_LINE, chunk_procedure
from docite_ai.chunking.text import count_tokens

TITLE = "Quy trình hoàn tiền"
FILLER = " ".join(["Nhân viên kiểm tra hồ sơ và ghi nhận vào hệ thống."] * 9)
TABLE = "|Mã|Phí|\n|---|---|\n|5|20|"


def chunks(*pages: str):
    return chunk_procedure(list(enumerate(pages, 1)), 448, 256, 448)


def paths(*pages: str) -> list[str]:
    return [p.section_path for p in chunks(*pages)]


def steps(first: int, last: int, body: str = FILLER) -> str:
    return "\n\n".join(f"Bước {n}: Việc {n}\n\n{body}" for n in range(first, last + 1))


def starts_of_steps(pieces) -> list[int]:
    return [int(n) for p in pieces for n in re.findall(r"(?m)^Bước (\d+):", p.text)]


def test_procedure_that_fits_is_one_chunk_without_range():
    pieces = chunks(f"# {TITLE}\n\nBước 1: Nhận\n\nBước 2: Duyệt")
    assert [p.section_path for p in pieces] == [TITLE]
    assert pieces[0].text == f"{TITLE}\n\nBước 1: Nhận\n\nBước 2: Duyệt"


def test_long_procedure_is_cut_between_steps():
    pieces = chunks(f"# {TITLE}\n\nMục đích: trả tiền.\n\n{steps(1, 9)}")
    assert all(count_tokens(p.text) <= 448 for p in pieces)
    assert pieces[0].section_path == f"{TITLE} › Bước 1–3" and "Mục đích" in pieces[0].text
    assert starts_of_steps(pieces) == list(range(1, 10))
    assert all(p.text.startswith("Bước ") for p in pieces[1:])


def test_single_step_group_has_no_range():
    long = FILLER * 2
    assert paths(f"# {TITLE}\n\n{steps(1, 3, long)}") == [f"{TITLE} › Bước {n}" for n in (1, 2, 3)]


def test_oversized_step_is_split_and_every_part_names_it():
    pages = f"# {TITLE}\n\nBước 1: Nhận\n\nBước 2: Duyệt\n\n{FILLER * 6}\n\nBước 3: Trả"
    pieces = chunks(pages)
    names = [p.section_path.removeprefix(f"{TITLE} › ") for p in pieces]
    assert names[0] == "Bước 1" and names[-1] == "Bước 3"
    assert len(names) > 3 and set(names[1:-1]) == {"Bước 2"}
    assert all(count_tokens(p.text) <= 448 for p in pieces)


def test_heading_stays_with_an_oversized_first_step():
    pieces = chunks(f"# {TITLE}\n\nBước 1: Nhận\n\n{FILLER * 6}")
    assert pieces[0].text.startswith(f"{TITLE}\n\nBước 1: Nhận")
    assert {p.section_path for p in pieces} == {f"{TITLE} › Bước 1"}


def test_intro_that_does_not_fit_is_its_own_piece():
    pieces = chunks(f"# {TITLE}\n\n{FILLER * 3}\n\n{steps(1, 3)}")
    assert [p.section_path for p in pieces] == [TITLE, f"{TITLE} › Bước 1–3"]
    assert "Bước" not in pieces[0].text


def test_step_marked_as_heading_is_a_step():
    md = f"# Quy trình A\n\n## Bước 1: Nhận\n\n{FILLER}\n\n## Bước 2: Duyệt\n\n{FILLER}"
    assert paths(md) == ["Quy trình A"]


def test_heading_below_a_step_heading_belongs_to_the_step():
    md = f"# Quy trình A\n\n## Bước 1: Nhận\n\n### Lưu ý\n\n{FILLER * 2}\n\n## Bước 2: Duyệt"
    pieces = chunks(md + f"\n\n{FILLER * 2}")
    assert [p.section_path for p in pieces] == ["Quy trình A › Bước 1", "Quy trình A › Bước 2"]
    assert "Lưu ý" in pieces[0].text


@pytest.mark.parametrize(
    ("numbers", "cut"),
    [((1, 2, 3), ["A › Bước 1", "A › Bước 2", "A › Bước 3"]), ((3, 5), None), ((1,), None)],
)
def test_numbered_lines_are_steps_only_when_rising_from_one(numbers, cut):
    md = "# A\n\n" + "\n\n".join(f"{n}. Việc\n\n{FILLER * 2}" for n in numbers)
    if cut:
        assert paths(md) == cut
    else:
        assert chunks(md) == chunk_general([(1, md)], 256)


def test_numbers_inside_buoc_steps_are_content():
    md = f"# A\n\nBước 1: Nhận\n\n1. a\n\n2. b\n\n{FILLER * 2}\n\nBước 2: Duyệt\n\n{FILLER * 2}"
    pieces = chunks(md)
    assert [p.section_path for p in pieces] == ["A › Bước 1", "A › Bước 2"]
    assert "1. a\n\n2. b" in pieces[0].text


def test_sub_steps_stay_with_their_parent():
    sub = "\n".join(["4.1. Kiểm tra", "a) Đối chiếu", "4.2. Ký"])
    md = "# A\n\n" + "\n\n".join(f"{n}. Việc {n}\n\n{FILLER}" for n in range(1, 4))
    [*_, last] = chunks(f"{md}\n\n4. Việc 4\n\n{sub}\n\n{FILLER}\n\n5. Việc 5\n\n{FILLER}")
    assert last.section_path == "A › Bước 4–5" and last.text.startswith(
        "4. Việc 4\n\n4.1. Kiểm tra"
    )


@pytest.mark.parametrize(
    "line", ["Bước 3 ở trên phải hoàn thành trước", "Bước 3.1: Kiểm tra", "Các bước 3: sau"]
)
def test_step_reference_is_not_a_step(line):
    assert not STEP_LINE.search(f"mở đầu\n{line}")


@pytest.mark.parametrize(
    "line",
    ["Bước 3: Ký", "BƯỚC 3. KÝ", "- _Bước 3 Ký_", "Bước 3", "Step 3 – Sign", "Bƣớc 3) Ký"],
)
def test_step_line_forms(line):
    assert STEP_LINE.search(f"mở đầu\n{line}\nsau")[1] == "3"


def test_new_heading_starts_a_new_procedure():
    pieces = chunks(f"# A\n\n{steps(1, 4)}\n\n# B\n\n{steps(1, 4)}")
    assert [p.section_path for p in pieces] == [
        "A › Bước 1–3",
        "A › Bước 4",
        "B › Bước 1–3",
        "B › Bước 4",
    ]


def test_numbering_that_restarts_without_a_heading_starts_a_new_group():
    # The parser misses some procedure titles; a range must never read "Bước 2–1".
    pieces = chunks(f"# A\n\n{steps(1, 2)}\n\n{steps(1, 2)}")
    assert [p.section_path for p in pieces] == ["A › Bước 1–2", "A › Bước 1–2"]


def test_table_inside_a_step_gets_its_path():
    md = f"# Quy trình A\n\nBước 1: Nhận\n\nBước 2: Thu phí\n\n{TABLE}\n\nBước 3: Trả"
    pieces = chunks(md)
    [table] = [p for p in pieces if p.text.startswith("| Mã | Phí |")]
    assert table.section_path == "Quy trình A › Bước 2"
    assert not any("| 5 | 20 |" in p.text for p in pieces if p != table)


def test_path_keeps_the_enclosing_headings():
    md = f"# Sổ tay\n\n## Quy trình A\n\n{steps(1, 4)}\n\n## Phạm vi\n\nToàn công ty."
    assert paths(md) == [
        "Sổ tay › Quy trình A › Bước 1–3",
        "Sổ tay › Quy trình A › Bước 4",
        "Sổ tay › Phạm vi",
    ]


def test_steps_across_pages_record_their_pages():
    pieces = chunks(f"# A\n\n{steps(1, 2)}", steps(3, 5))
    assert [(p.section_path, p.page_number, p.page_end) for p in pieces] == [
        ("A › Bước 1–3", 1, 2),
        ("A › Bước 4–5", 2, 2),
    ]


def test_procedure_without_steps_equals_general():
    md = [
        (1, f"# Sổ tay\n\n## Mục đích\n\n{FILLER * 3}\n\n### Phạm vi\n\n## Trách nhiệm\n\nhai"),
        (2, f"ba\n\n# Phụ lục\n\n{FILLER}\n\n# Cuối"),
    ]
    assert chunk_procedure(md, 448, 256, 448) == chunk_general(md, 256)


def test_words_are_not_lost():
    md = [
        (1, f"# Sổ tay\n\nMở đầu.\n\n## Quy trình A\n\nMục đích.\n\n{steps(1, 5)}"),
        (2, f"{steps(6, 7)}\n\n## Bước 8: Lưu\n\n{FILLER * 6}\n\n# Phụ lục\n\n{FILLER}"),
    ]
    words = [w for _, text in md for w in text.split() if w.strip("#")]
    assert [w for p in chunk_procedure(md, 448, 256, 448) for w in p.text.split()] == words
