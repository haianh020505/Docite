"""Chunker for procedures: one piece per procedure if it fits, else cut between steps."""

import re
from collections.abc import Iterator
from dataclasses import dataclass, field

from docite_ai.chunking.general import join_path, pack_elements, push_heading, split_units
from docite_ai.chunking.tables import chunk_table, read_elements
from docite_ai.chunking.text import STEP_LINE, Element, Piece, count_tokens

NUMBERED_LINE = re.compile(r"\s*(\d+)[.)](?=\s|$)")


@dataclass
class _Step:
    number: int | None = None  # None for the text before the first step
    units: list[tuple[int, str]] = field(default_factory=list)  # (page, text)
    tables: list[Element] = field(default_factory=list)


def chunk_procedure(
    md_pages: list[tuple[int, str]], max_tokens: int, prose_max_tokens: int, table_target: int
) -> list[Piece]:
    """Cut every headed section between its steps; one without steps follows general."""

    def on_table(element: Element, path: str) -> list[Piece]:
        return chunk_table(element.table, element.page, path, table_target)

    pieces: list[Piece] = []
    headings: list[tuple[int, str]] = []  # enclosing (level, text), outer → inner
    for heads, body in _sections(read_elements(md_pages)):
        intro, *steps = _steps(body)
        if not steps:
            pieces += pack_elements([*heads, *body], prose_max_tokens, on_table, headings)
            continue
        for head in heads:
            push_heading(headings, head.level, head.text)
        for label, group in _groups(heads, intro, steps, max_tokens):
            units = [unit for step in group for unit in step.units]
            path = _with_label(headings, label)
            for text, first, last in split_units(units, "\n\n", max_tokens):
                pieces.append(Piece(text, first, last, path))
            for step in group:
                step_path = _with_label(headings, _label([step]))
                pieces += [p for table in step.tables for p in on_table(table, step_path)]
    return pieces


def _sections(elements: list[Element]) -> Iterator[tuple[list[Element], list[Element]]]:
    """Yield (headings, body) per procedure; headings that belong to a step stay in the body."""
    heads: list[Element] = []
    body: list[Element] = []
    step_level = 0  # level of the current step's heading; 0 if the step is not a heading
    for element in elements:
        is_step = STEP_LINE.search(element.text)
        if element.level and not is_step and not 0 < step_level < element.level:
            if body:
                yield heads, body
                heads, body = [], []
            heads.append(element)
            step_level = 0
        else:
            body.append(element)
            if is_step:
                step_level = element.level
    if heads or body:
        yield heads, body


def _step_numbers(lines: list[str]) -> list[int | None]:
    """Return the step number each line starts, or None."""
    named = [STEP_LINE.match(line) for line in lines]
    if any(named):
        return [int(match[1]) if match else None for match in named]
    numbers: list[int | None] = []
    expected = 1
    for line in lines:
        match = NUMBERED_LINE.match(line)
        rises = match is not None and int(match[1]) == expected
        numbers.append(expected if rises else None)
        expected += rises
    return numbers if expected > 2 else [None] * len(lines)


def _steps(body: list[Element]) -> list[_Step]:
    """Return the text before the first step, then every step with its text and tables."""
    texts = [element.text.split("\n") if not element.table else [] for element in body]
    numbers = iter(_step_numbers([line for lines in texts for line in lines]))
    steps = [_Step()]
    for element, lines in zip(body, texts, strict=True):
        if element.table:
            steps[-1].tables.append(element)
        block: list[str] = []
        for line in lines:
            number = next(numbers)
            if number is not None:
                if block:
                    steps[-1].units.append((element.page, "\n".join(block)))
                    block = []
                steps.append(_Step(number))
            block.append(line)
        if block:
            steps[-1].units.append((element.page, "\n".join(block)))
    return steps


def _groups(
    heads: list[Element], intro: _Step, steps: list[_Step], max_tokens: int
) -> Iterator[tuple[str, list[_Step]]]:
    """Yield (step range, steps); the range is empty for a whole procedure and for its intro."""

    def fits(group: list[_Step]) -> bool:
        text = "\n\n".join(unit for step in group for _, unit in step.units)
        return count_tokens(text) <= max_tokens

    has_intro = bool(intro.units)
    intro.units[:0] = [(head.page, head.text) for head in heads]
    if fits([intro, *steps]):
        yield "", [intro, *steps]
        return
    group = [intro]
    if has_intro and not fits([intro, steps[0]]):
        yield "", group
        group = []
    for step in steps:
        # Numbering restarts when the parser missed the next procedure's title.
        last = group[-1].number if group else None
        if last is not None and (step.number <= last or not fits([*group, step])):
            yield _label(group), group
            group = []
        group.append(step)
    yield _label(group), group


def _label(group: list[_Step]) -> str:
    numbers = [step.number for step in group if step.number is not None]
    if not numbers:
        return ""
    return f"Bước {numbers[0]}" + (f"–{numbers[-1]}" if len(numbers) > 1 else "")


def _with_label(headings: list[tuple[int, str]], label: str) -> str:
    return join_path([*headings, (0, label)] if label else headings)
