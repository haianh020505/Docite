import pytest

from docite_ai.chunking.tables import chunk_table, read_elements, table_runs
from docite_ai.chunking.text import STEP_LINE, Table, count_tokens

COLS = "|Mã|Xây dựng|\n|---|---|\n"
FIRST = COLS + "|5|1.280,4|"
NEXT = "|10|997,4|\n|---|---|\n|100|923,3|"


def tables(*pages: str) -> list[Table]:
    return [e.table for e in read_elements(list(enumerate(pages, 1))) if e.table]


def texts(*pages: str) -> list[str]:
    return [e.text for e in read_elements(list(enumerate(pages, 1))) if not e.table]


def data_rows(pieces, repeated: int) -> list[str]:
    return [line for p in pieces for line in p.text.split("\n")[repeated:]]


def words(count: int) -> str:
    text = " ".join(["đất"] * count)
    assert count_tokens(text) == count
    return text


def test_every_row_group_repeats_title_unit_and_columns():
    rows = "\n".join(f"|{n}|{n}.280,4|" for n in range(60))
    [table] = tables(f"Bảng 2. Năng suất\n\nĐơn vị tính: triệu đồng\n\n{COLS}{rows}")
    pieces = chunk_table(table, 1, "", 128)
    head = "Bảng 2. Năng suất\nĐơn vị tính: triệu đồng\n| Mã | Xây dựng |\n"
    assert len(pieces) > 1
    assert all(p.text.startswith(head) for p in pieces)
    assert all(count_tokens(p.text) <= 128 for p in pieces)
    assert data_rows(pieces, 3) == [f"| {n} | {n}.280,4 |" for n in range(60)]


def test_table_that_fits_target_stays_whole():
    [table] = tables(FIRST)
    assert [p.text for p in chunk_table(table, 1, "A", 128)] == [
        "| Mã | Xây dựng |\n| 5 | 1.280,4 |"
    ]


def test_title_and_unit_lines_move_into_the_table():
    page = f"Mở đầu.\n\nBiểu mẫu số 3: Thu\n\n(Đơn vị: triệu đồng)\n\nTại ngày 31/12\n\n{FIRST}"
    [table] = tables(page)
    assert (table.title, table.unit) == (
        "Biểu mẫu số 3: Thu",
        "(Đơn vị: triệu đồng); Tại ngày 31/12",
    )
    assert texts(page) == ["Mở đầu."]


def test_heading_title_stays_a_heading():
    elements = read_elements([(1, f"## Phụ lục 1A Năng suất\n\n{FIRST}")])
    assert [(e.level, e.text) for e in elements] == [(2, "Phụ lục 1A Năng suất"), (0, "")]
    assert elements[1].table.title == "Phụ lục 1A Năng suất"


def test_long_paragraph_about_a_table_is_not_its_title():
    paragraph = "Bảng 2 cho thấy " + words(80)
    [table] = tables(f"{paragraph}\n\n{FIRST}")
    assert table.title == "" and texts(f"{paragraph}\n\n{FIRST}") == [paragraph]


def test_title_inside_first_row_becomes_title():
    [t] = tables("|**Bảng 3.36 PRP 14**||\n|---|---|\n|**A**. Tác nhân|**B**. Nhóm|\n|Sinh học|B|")
    assert (t.title, t.columns, t.rows) == (
        "Bảng 3.36 PRP 14",
        ["A. Tác nhân", "B. Nhóm"],
        [["Sinh học", "B"]],
    )


def test_continuation_inherits_columns_and_restores_first_row():
    first, second = tables(f"Bảng 1. A\n\n{FIRST}", "|5|1.280,4|\n|---|---|\n|10|997,4|")
    assert second.title == first.title == "Bảng 1. A"
    assert second.columns == ["Mã", "Xây dựng"]
    assert second.rows == [["5", "1.280,4"], ["10", "997,4"]]


def test_continuation_drops_a_repeated_column_row():
    assert tables(FIRST, COLS + "|10|997,4|")[1].rows == [["10", "997,4"]]


def test_continuation_across_three_pages():
    third = tables(FIRST, NEXT, "|7|1|\n|---|---|\n|8|2|")[2]
    assert third.columns == ["Mã", "Xây dựng"] and third.rows == [["7", "1"], ["8", "2"]]


def test_continuation_skips_running_header_and_tiep_theo():
    pages = [
        f"**Sổ tay 2025**\n\nBảng 2. Thu\n\n{FIRST}\n\n1",
        f"**Sổ tay 2025**\n\nBảng 2 (tiếp theo)\n\n{NEXT}\n\n2",
        "**Sổ tay 2025**\n\nHết.\n\n3",
    ]
    second = tables(*pages)[1]
    assert (second.title, second.columns) == ("Bảng 2. Thu", ["Mã", "Xây dựng"])
    assert second.rows[0] == ["10", "997,4"]
    assert texts(*pages) == ["Hết."]


@pytest.mark.parametrize("between", ["## Mục mới", "Bảng 3. Khác", "Một đoạn văn bình thường."])
def test_continuation_is_blocked(between):
    assert tables(FIRST, f"{between}\n\n{NEXT}")[1].columns == ["10", "997,4"]


def test_text_after_the_first_table_blocks_continuation():
    assert tables(f"{FIRST}\n\nNguồn: khảo sát.", NEXT)[1].columns == ["10", "997,4"]


def test_continuation_needs_equal_column_count():
    second = tables(FIRST, "|10|997,4|x|\n|---|---|---|\n|100|923,3|y|")[1]
    assert second.columns == ["10", "997,4", "x"]


def test_continuation_needs_consecutive_pages():
    assert tables(FIRST, "", NEXT)[1].columns == ["10", "997,4"]


def test_oversized_row_is_split_by_cell_with_column_names():
    first = "Kho hàng " + words(17)
    row = [first, words(300), words(700)]
    table = Table("Bảng 1. A", "Đơn vị: m2", ["Khu vực", "Hành động", "Hồ sơ"], [row])
    pieces = chunk_table(table, 1, "", 448)
    assert all(count_tokens(p.text) <= 448 for p in pieces)
    assert all(p.text.startswith("Bảng 1. A\nĐơn vị: m2\nKho hàng") for p in pieces)
    assert all(any(f"{c}: " in p.text for c in ("Hành động", "Hồ sơ")) for p in pieces)
    assert sum(p.text.split().count("đất") for p in pieces) == 1000 + 17 * len(pieces)


def test_oversized_first_cell_loses_no_text():
    table = Table("", "", ["Nội dung"], [[words(700)]])
    pieces = chunk_table(table, 1, "", 128)
    assert all(count_tokens(p.text) <= 448 for p in pieces)
    assert all("Nội dung: " in p.text for p in pieces)
    # The 32-token start of the cell opens every part; the cell itself follows in full.
    parts = [p.text.split("Nội dung: ", 1)[1] for p in pieces]
    assert sum(part.split().count("đất") for part in parts) == 700


def test_long_repeated_part_is_capped():
    rows = [[str(n), "x"] for n in range(100)]
    title, unit = "Bảng 1 " + words(58), "Đơn vị: " + words(37)
    # Title + unit + columns is over 128; title + columns fits: only the unit goes.
    pieces = chunk_table(Table(title, unit, ["Mã", words(40)], rows), 1, "", 256)
    assert len(pieces) > 1
    assert all(p.text.startswith(f"{title}\n| Mã |") for p in pieces)
    pieces = chunk_table(Table(title, unit, ["Mã", words(100)], rows), 1, "", 256)
    assert all(p.text.startswith("| Mã |") for p in pieces)
    assert title in pieces[0].text and not any(title in p.text for p in pieces[1:])
    # Columns alone over the budget: every later chunk repeats at most 128 tokens and has a row.
    pieces = chunk_table(Table("", "", ["Mã", words(300)], rows), 1, "", 256)
    heads = {p.text.split("\n")[0] for p in pieces}
    assert len(heads) == 1 and count_tokens(heads.pop()) <= 128
    assert all(count_tokens(p.text) <= 448 and "\n" in p.text for p in pieces)


def test_text_cut_from_the_repeated_part_is_stored_once():
    unit = "Đơn vị: " + words(60)
    table = Table("Bảng 1 " + words(58), unit, ["Mã", words(90) + " cuối"], [["1", "2"]])
    text = "\n".join(p.text for p in chunk_table(table, 1, "", 448))
    assert unit in text and table.title in text and "cuối" in text


def test_irregular_rows_keep_every_cell():
    [table] = tables(COLS + "|chỉ một|\n|1|2|3|4|\n|||")
    assert table.rows == [["chỉ một"], ["1", "2", "3", "4"]]
    [piece] = chunk_table(table, 1, "", 448)
    assert piece.text.endswith("| chỉ một |\n| 1 | 2 | 3 | 4 |")


def test_table_without_data_rows_is_one_chunk():
    [table] = tables("|Bảng 1. A||\n|---|---|\n|Mã|Giá|")
    assert [p.text for p in chunk_table(table, 1, "", 128)] == ["Bảng 1. A\n| Mã | Giá |"]


def test_escaped_pipe_and_br_in_cells():
    [table] = tables(COLS + r"|a\|b|c<br>d|" + "\n|> 5|-|")
    assert table.rows == [["a|b", "c d"], ["> 5", "-"]]


def test_chunk_records_its_own_page_only():
    table = Table("", "", ["Mã"], [[str(n)] for n in range(200)])
    pieces = chunk_table(table, 7, "A › B", 128)
    assert {(p.page_number, p.page_end, p.section_path) for p in pieces} == {(7, 7, "A › B")}


def test_running_header_lines_are_dropped_but_other_text_is_kept():
    pages = [f"BÁO CÁO CHÍNH\n\nĐoạn {word}.\n\nTrang {n}" for n, word in enumerate("abc", 1)]
    assert texts(*pages) == ["Đoạn a.", "Đoạn b.", "Đoạn c."]
    assert texts(*pages[:2])[0] == "BÁO CÁO CHÍNH"


def test_running_header_on_every_other_page_is_dropped():
    pages = [f"{h}\n\nĐoạn {w}." for h, w in zip(["Sách B", "Chương A"] * 3, "abcdef", strict=True)]
    assert texts(*pages) == [f"Đoạn {w}." for w in "abcdef"]


def test_repeated_content_lines_are_kept():
    # Boilerplate of one procedure per 4 pages, and a heading that opens every page.
    pages = [
        f"## I. Đại cương\n\n{f'3.1. Mã thủ tục: 1.0{n}' if n % 4 == 0 else f'Đoạn {w}.'}"
        for n, w in enumerate("abcdefghijkl")
    ]
    kept = texts(*pages)
    assert kept.count("I. Đại cương") == 12
    assert [t for t in kept if "Mã" in t] == [f"3.1. Mã thủ tục: 1.0{n}" for n in (0, 4, 8)]


def test_step_lines_are_not_running_lines():
    assert texts("Bước 1:\n\na", "Bước 2:\n\nb", "Bước 3:\n\nc")[::2] == [
        "Bước 1:",
        "Bước 2:",
        "Bước 3:",
    ]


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


def test_repeated_title_and_unit_lines_are_not_running_lines():
    pages = [f"Biểu số {n}\n\nĐơn vị: triệu đồng\n\n{FIRST}" for n in (48, 50, 51)]
    assert [(t.title, t.unit) for t in tables(*pages)] == [
        (f"Biểu số {n}", "Đơn vị: triệu đồng") for n in (48, 50, 51)
    ]


def test_two_line_pipe_run_is_text_not_a_table():
    assert table_runs("|a|b|\n|c|d|") == []
    assert tables("|a|b|\n|c|d|") == [] and texts("|a|b|\n|c|d|") == ["|a|b|\n|c|d|"]


def test_column_names_over_several_rows_are_joined():
    [table] = tables(
        "|||||So sánh||\n|---|---|---|---|---|---|\n"
        "|STT|Nội dung|2024|Quyết toán|Tuyệt đối|%|\n|A|B|1|2|3=2-1|4=2/1|\n"
        "|I|Thu|90,7|132,8|42|146|"
    )
    assert table.columns == [
        "STT",
        "Nội dung",
        "2024",
        "Quyết toán",
        "So sánh Tuyệt đối",
        "%",
    ]
    assert table.rows[0] == ["A", "B", "1", "2", "3=2-1", "4=2/1"]


def test_years_under_a_full_group_row_are_joined():
    [table] = tables("||Năng|suất|\n|---|---|---|\n||2011|2016|\n|Hà Nội|1.298,21|1.293,20|")
    assert table.columns == ["", "Năng 2011", "suất 2016"]


def test_continuation_drops_repeated_column_rows():
    head = "|||Năm 2025|\n|---|---|---|\n|TT|Chỉ tiêu|Quyết toán|\n"
    first, second = tables(head + "|1|Thu|1.280,4|", head + "|2|Chi|997,4|")
    assert second.columns == first.columns == ["TT", "Chỉ tiêu", "Năm 2025 Quyết toán"]
    assert second.rows == [["2", "Chi", "997,4"]]


@pytest.mark.parametrize(
    "rows",
    [
        "||Vai trò|\n|---|---|\n|Kho|Nhập hàng|\n|Quầy|Bán hàng|",  # no numbers: rows are data
        "||1.280,4|\n|---|---|\n|Kho|Nhập hàng|\n|Quầy|5|",  # a data row starts the page
        "|Mã|Giá|\n|---|---|\n|Hàng tươi|Loại A|\n|Cá|5|",  # no blank column name
        "|||Giá|\n|---|---|---|\n|Cá|tươi|\n|Tôm|sống|5|",  # another number of cells
        "||2016|2017|\n|---|---|---|\n|Miền Bắc|–3,9|–1,1|\n|Miền Nam|0,5|0,0|",  # en dash
        "||Đô thị|Nông thôn|\n|---|---|---|\n|Ngoại trú|||\n|Viện công|58,3|38,9|",  # group row
        "||Hạn|Ghi chú|\n|---|---|---|\n|Sở|Tháng 10|gửi Quỹ|\n|Quỹ|15|gửi Sở|",  # blank corner
        "|||Giá|\n|---|---|---|\n|Hải sản|||\n|Tôm|sống|5|",  # group row, two blank names
    ],
)
def test_rows_that_are_not_column_names_stay_data(rows):
    [table] = tables(rows)
    assert len(table.rows) == 2
