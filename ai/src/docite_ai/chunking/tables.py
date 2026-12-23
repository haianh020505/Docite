"""Read markdown tables and cut them between rows, repeating title, unit and column names."""

import re
from collections import defaultdict

from docite_ai.chunking.general import HEADING, blocks, plain, split_text
from docite_ai.chunking.text import (
    STEP_LINE,
    Element,
    Piece,
    Table,
    count_tokens,
    truncate_to_tokens,
)

CHUNK_MAX_TOKENS = 448
REPEATED_MAX_TOKENS = 128
NAME_MAX_TOKENS = 32  # first cell and column names repeated on the parts of a split row
CAPTION_MAX_TOKENS = 64  # a longer line above a table is a paragraph about it
CAPTION_LINES = 5
RUNNING_LINES = 3
RUNNING_MIN_PAGES = 3
RUNNING_MAX_GAP = 2

TITLE = re.compile(r"(?i)^(?:bảng|biểu(?: mẫu)?|phụ lục|table)\s+(?:số\s+)?\d")
UNIT = re.compile(
    r"(?i)đơn vị tính|đơn vị:|\bđvt\b|\bunit:"
    r"|^\W*(?:kỳ(?=\s*[:\d]| báo cáo| kế toán)|tại ngày|cho năm)"
)
CONTINUED = re.compile(r"(?i)tiếp theo")
SEPARATOR = re.compile(r"\|(?:\s*:?-{3,}:?\s*\|)+\s*")
NUMBER_CELL = re.compile(r"(?!(?:19|20)\d\d$)[-–−(]?\d[\d.,]*[)%]?")  # a year is a column name
COLUMN_ROWS = 4
CELL_BORDER = re.compile(r"(?<!\\)\|")


def _table_spans(lines: list[str]) -> list[tuple[int, int]]:
    """Return [start, end) of every run of at least 3 consecutive "|" lines."""
    spans = []
    start = 0
    for index, line in enumerate([*lines, ""]):
        if not line.startswith("|"):
            if index - start >= 3:
                spans.append((start, index))
            start = index + 1
    return spans


def table_runs(markdown: str) -> list[list[str]]:
    lines = markdown.splitlines()
    return [lines[start:end] for start, end in _table_spans(lines)]


def _cells(line: str) -> list[str]:
    parts = CELL_BORDER.split(plain(line))[1:]
    if parts and not parts[-1].strip():
        parts.pop()  # what follows the closing border
    return [" ".join(part.replace("\\|", "|").split()) for part in parts]


def _drop_running_lines(numbers: list[int], pages: list[list[str]]) -> None:
    """Blank page numbers and running headers and footers in place."""
    at: dict[tuple[int, str], list[tuple[int, list[str], int]]] = defaultdict(list)
    for number, lines in zip(numbers, pages, strict=True):
        filled = [index for index, line in enumerate(lines) if plain(line)]
        edges = [*enumerate(filled[:RUNNING_LINES])]
        edges += [(-n, index) for n, index in enumerate(reversed(filled[-RUNNING_LINES:]), 1)]
        for offset, index in edges:
            text = plain(lines[index])
            # Headings and captions repeat too ("I. Đại cương", "Đơn vị: …"), but are content.
            if lines[index].startswith(("#", "|")) or any(
                pattern.search(text) for pattern in (TITLE, UNIT, STEP_LINE)
            ):
                continue
            key = " ".join(re.sub(r"\d+", "", text).split())
            at[offset, key].append((number, lines, index))
    for (_, key), places in at.items():
        # A header repeats on neighbouring pages, or every other page when left and right differ.
        # Sentences repeated from one procedure to the next are further apart.
        runs = [places[:1]]
        for place in places[1:]:
            if place[0] - runs[-1][-1][0] <= RUNNING_MAX_GAP:
                runs[-1].append(place)
            else:
                runs.append([place])
        for run in runs:
            if not key or len(run) >= RUNNING_MIN_PAGES:
                for _, lines, index in run:
                    lines[index] = ""


def _join_column_rows(rows: list[list[str]]) -> list[list[str]]:
    """Join column names spread over several rows into the first row.

    Forms print a group name ("So sánh") above its columns, so the first row has blanks. Only
    rows above the first number are joined: without numbers, names and data look the same.
    """
    data = next((n for n, row in enumerate(rows) if any(map(NUMBER_CELL.fullmatch, row))), 0)
    columns, joined = rows[0], 1
    for row in rows[1 : min(data, COLUMN_ROWS)]:
        # A full row whose corner alone is blank is complete, unless the next corner is blank too.
        complete = all(columns[1:]) and (columns[0] or row[0])
        if complete or not any(row[1:]) or len(row) != len(columns):
            break
        columns = [" ".join(filter(None, pair)) for pair in zip(columns, row, strict=True)]
        joined += 1
    return [columns, *rows[joined:]]


def _read_table(lines: list[str], start: int, end: int, floor: int) -> Table | None:
    """Parse lines[start:end]; caption lines above it, down to floor, are blanked and moved in."""
    run = lines[start:end]
    if len(run) > 1 and SEPARATOR.fullmatch(run[1]):
        del run[1]
    rows = [cells for cells in map(_cells, run) if any(cells)]
    if not rows:
        return None
    title = ""
    first_row = " ".join(cell for cell in rows[0] if cell)
    if len(rows) > 1 and TITLE.match(first_row):
        title = first_row
        rows = rows[1:]
    rows = _join_column_rows(rows)
    units: list[str] = []
    above = [index for index in range(floor, start) if plain(lines[index])][-CAPTION_LINES:]
    for index in reversed(above):
        text = plain(lines[index])
        heading = HEADING.match(lines[index])
        if not heading and count_tokens(text) > CAPTION_MAX_TOKENS:
            continue
        if not title and TITLE.match(text):
            title = text
        elif UNIT.search(text) and not TITLE.match(text):
            units.insert(0, text)
        else:
            continue
        if not heading:
            lines[index] = ""
    return Table(title, "; ".join(units), rows[0], rows[1:])


def _continue(previous: Table, table: Table) -> Table:
    """Give a table the caption and columns of the one it continues from the previous page."""
    # The parser presents the page's first row as column names; it is data unless repeated.
    first = [] if table.columns == previous.columns else [table.columns]
    return Table(previous.title, previous.unit, previous.columns, [*first, *table.rows])


def _continues(previous: list[Element], before: list[Element], table: Table) -> bool:
    """Tell whether a page's first table continues the table that ends the previous page."""
    if not previous or not previous[-1].table:
        return False
    captions = [element.text for element in before]
    if table.title or table.unit:
        captions.append(table.title)
    return len(table.columns) == len(previous[-1].table.columns) and all(
        TITLE.match(text) and CONTINUED.search(text) for text in captions
    )


def read_elements(md_pages: list[tuple[int, str]]) -> list[Element]:
    """Split pages into headings, text blocks and tables, without running headers and footers."""
    pages = [markdown.splitlines() for _, markdown in md_pages]
    _drop_running_lines([number for number, _ in md_pages], pages)
    elements: list[Element] = []
    previous: list[Element] = []
    previous_number = None
    for (number, _), lines in zip(md_pages, pages, strict=True):
        current: list[Element] = []
        floor = 0
        for start, end in [*_table_spans(lines), (len(lines), len(lines))]:
            table = _read_table(lines, start, end, floor)
            for level, text in blocks("\n".join(lines[floor:start])):
                current.append(Element(number, level, text))
            if table:
                current.append(Element(number, 0, "", table))
            floor = end
        index = next((n for n, element in enumerate(current) if element.table), None)
        if index is not None and previous_number == number - 1:
            table = current[index].table
            if _continues(previous, current[:index], table):
                table = _continue(previous[-1].table, table)
                current[index] = Element(number, 0, "", table)
        elements += current
        previous, previous_number = current, number
    return elements


def _row(cells: list[str]) -> str:
    return f"| {' | '.join(cells)} |"


def chunk_table(table: Table, page: int, section_path: str, target: int) -> list[Piece]:
    """Pack whole rows up to target tokens; every chunk starts with title, unit and columns."""
    title, unit, columns = table.title, table.unit, _row(table.columns)

    def text(rows: list[str]) -> str:
        return "\n".join(filter(None, [title, unit, columns, *rows]))

    # What does not fit the repeated part is stored once, as the first rows.
    cut: list[list[str]] = []
    if unit and count_tokens(text([])) > REPEATED_MAX_TOKENS:
        cut, unit = [[unit]], ""
    if title and count_tokens(text([])) > REPEATED_MAX_TOKENS:
        cut, title = [[title], *cut], ""
    if count_tokens(text([])) > REPEATED_MAX_TOKENS:
        cut.append(table.columns)
        columns = truncate_to_tokens(columns, REPEATED_MAX_TOKENS)

    texts: list[str] = []
    group: list[str] = []
    for row in [*cut, *table.rows]:
        line = _row(row)
        oversized = count_tokens(text([line])) > CHUNK_MAX_TOKENS
        if group and (oversized or count_tokens(text([*group, line])) > target):
            texts.append(text(group))
            group = []
        if oversized:
            texts += _split_row(title, unit, table.columns, row)
        else:
            group.append(line)
    if group or not texts:
        texts.append(text(group))
    return [Piece(part, page, page, section_path) for part in texts]


def _split_row(title: str, unit: str, columns: list[str], row: list[str]) -> list[str]:
    """Write one oversized row as "column: cell" lines, each part opening with its first cell."""
    first = truncate_to_tokens(row[0], NAME_MAX_TOKENS)
    prefix = "\n".join(filter(None, [title, unit, first]))
    names = [truncate_to_tokens(name, NAME_MAX_TOKENS) for name in columns]
    names += [""] * (len(row) - len(names))
    lines = []
    for name, cell in list(zip(names, row, strict=False))[first == row[0] :]:
        if not cell:
            continue
        label = f"{name}: " if name else ""
        budget = CHUNK_MAX_TOKENS - count_tokens(f"{prefix}\n{label}")
        lines += [label + part for part in split_text(cell, budget)]
    texts = [f"{prefix}\n{lines[0]}".strip()]
    for line in lines[1:]:
        if count_tokens(f"{texts[-1]}\n{line}") <= CHUNK_MAX_TOKENS:
            texts[-1] += f"\n{line}"
        else:
            texts.append(f"{prefix}\n{line}".strip())
    return texts
