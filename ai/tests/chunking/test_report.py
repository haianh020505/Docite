from docite_ai.chunking.general import chunk_general
from docite_ai.chunking.report import chunk_report

TABLE = "|Mã|Xây dựng|\n|---|---|\n|5|1.280,4|"


def test_report_without_tables_equals_general():
    md = [(1, "# A\n\nmột\n\n## B\n\nhai"), (2, "ba")]
    assert chunk_report(md, 256, 448) == chunk_general(md, 256)


def test_prose_and_table_never_share_a_chunk():
    pieces = chunk_report([(1, f"# Kết quả\n\nmột\n\n{TABLE}\n\nhai")], 256, 448)
    assert [p.text for p in pieces] == [
        "Kết quả\n\nmột",
        "| Mã | Xây dựng |\n| 5 | 1.280,4 |",
        "hai",
    ]
    assert {p.section_path for p in pieces} == {"Kết quả"}


def test_heading_directly_above_table_is_kept_in_the_path_only():
    [piece] = chunk_report([(1, f"## Phụ lục\n\n{TABLE}")], 256, 448)
    assert piece.section_path == "Phụ lục" and piece.text.startswith("| Mã |")


def test_table_target_sets_the_row_group_size():
    md = [(3, TABLE + "".join(f"\n|{n}|{n}.280,4|" for n in range(60)))]
    small, large = chunk_report(md, 256, 128), chunk_report(md, 256, 448)
    assert len(small) > len(large) > 0
    assert {(p.page_number, p.page_end) for p in small} == {(3, 3)}


def test_heading_that_leaves_the_path_before_a_table_is_not_lost():
    [table, prose] = chunk_report([(1, f"# Cơ cấu\n\n# Phụ lục\n\n{TABLE}\n\nhai")], 256, 448)
    assert table.section_path == "Phụ lục"
    assert (prose.text, prose.section_path) == ("Cơ cấu\n\nhai", "Phụ lục")
