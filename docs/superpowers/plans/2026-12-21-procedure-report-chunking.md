# Procedure and Report Chunking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two document types, `procedure` (cut between steps) and `report` (tables cut between rows with column names repeated), and ship each only if it beats `general` on the same documents.

**Architecture:** `report` and `procedure` read the page markdown that `general` already uses. A new `tables.py` turns it into headings, text and `Table` objects and cuts tables; `report` runs those through the existing `general` packer, `procedure.py` groups steps. Detection stays rule-based. The eval gate runs before any API, database or web change, so a label that fails never reaches them.

**Tech Stack:** PyMuPDF / pymupdf4llm 2.0, FastEmbed e5-small tokenizer, ChromaDB, FastAPI + SQLAlchemy 2 async + Alembic, React 19 + TypeScript, pytest, Ruff.

**Spec:** `docs/superpowers/specs/2026-12-21-procedure-report-chunking-design.md` (P1–P14). It extends `docs/superpowers/specs/2026-11-30-doc-type-chunking-design.md`. Vocabulary: `GLOSSARY.md`.

## Global Constraints

- Types: `legal`, `procedure`, `report`, `slides`, `general`, in that UI order after `Tự động nhận diện`. New UI labels: `Quy trình / hướng dẫn nghiệp vụ`, `Báo cáo / tài liệu nhiều bảng`.
- Token counts use `count_tokens` (e5-small, untruncated, no special tokens). Chunk ≤ 448; prose in `general`, `report` and step-less `procedure` sections ≤ `AI_CONFIG.general_max_tokens` (256); header ≤ 48; `passage: ` + header + `\n` + chunk + special tokens ≤ 512.
- Table chunk: repeated part ≤ 128 tokens; packing target `AI_CONFIG.table_target_tokens` (128 or 448, chosen in Task 8); never spans pages; never shares a chunk with prose.
- `general` output must stay byte-identical to `chunker_version` 2.
- Stored text keeps its original letter case. No overlap. No LLM call during ingestion. No new dependency. `use_ocr=False`. The markdown is parsed at most once per document.
- Page numbers are physical. Text is NFC-normalized.
- Every Chroma call keeps the `tenant_id` filter; `tenant_id` comes only from the JWT.
- Do not touch `src-CustomGPT/`, `src-docite-temp/`, `.agents/` or the uncommitted change in `apps/api/pyproject.toml`. Never print `.env`.
- Commit steps run only if the user has allowed commits for this plan, on a feature branch, never on `main`. No push.
- Python: `ai/.venv/Scripts/python.exe` for `ai/` and `evals/`; `apps/api/.venv/Scripts/python.exe -m …` for the API (its `.exe` launchers are broken).
- The dev laptop has little free memory (1 GB at planning time): run one ingest or eval at a time, in the background.

## Review Focus

1. **Irregular tables** (rows with more or fewer cells than the column row, blank cells, a table with only a column row): no crash, no lost cell → Task 3 `test_irregular_rows_keep_every_cell`, `test_table_without_data_rows_is_one_chunk`.
2. **Two unrelated tables on adjacent pages with equal column counts**: must not inherit each other's column names when a heading, a `Bảng N` line or ordinary text separates them → Task 3 `test_continuation_is_blocked`.
3. **Admin forces a type on the wrong document** (`report` without tables, `procedure` without steps): same chunks as `general`, never zero → Task 4 `test_report_without_tables_equals_general`, Task 5 `test_procedure_without_steps_equals_general`.
4. **Very wide or very long table headers**: the embedded input must stay ≤ 512 tokens and each chunk must still carry data → Task 3 `test_long_repeated_part_is_capped`, Task 6 `test_table_and_step_chunks_fit_512`.
5. **A sentence that starts a line with "Bước 3 ở trên…"**: it is a reference, not a new step → Task 5 `test_step_reference_is_not_a_step`.

## File structure

| File | Responsibility |
|---|---|
| `ai/src/docite_ai/chunking/text.py` | plus `Table`, `Element` |
| `ai/src/docite_ai/chunking/tables.py` (new) | `table_runs()`, `read_elements()`, `chunk_table()` |
| `ai/src/docite_ai/chunking/report.py` (new) | `chunk_report()` |
| `ai/src/docite_ai/chunking/procedure.py` (new) | step patterns, `chunk_procedure()` |
| `ai/src/docite_ai/chunking/general.py` | `pack_elements()` extracted from `chunk_general()` |
| `ai/src/docite_ai/chunking/{detect,legal,__init__}.py` | new rules, `Điều` forms, dispatch, `build_header` |
| `ai/src/docite_ai/{types,config,pipeline}.py` | `DocType`, budgets, prompt context |
| `evals/{dataset,run_eval}.py`, `evals/metrics/retrieval.py`, `evals/tools/type_shares.py` (new) | `must_contain`, context completeness, run options, detection shares |
| `evals/datasets/{manifest.json,questions.jsonl,README.md}` | `eval-t5`, `eval-t6` |
| `apps/api/app/models/document.py`, new migration | CHECK constraints |
| `apps/web/src/lib/types.ts`, `apps/web/src/pages/DocumentsPage.tsx` | labels |

## Order

```text
T1 eval support ── T2 corpus + questions (user reviews) ─────────────┐
T3 tables ─ T4 report ─ T5 procedure ─ T6 detection + dispatch ──────┴─ T8 gate ─ T9 API + web ─ T10 case test, full run, re-ingest, report
T7 prompt context + "Điều" forms (independent; before T8)
```

Three user stops: the questions in Task 2, the gate result in Task 8, and the re-ingest in Task 10.

---

### Task 1: Eval support

**Files:**
- Modify: `evals/metrics/retrieval.py`, `evals/dataset.py`, `evals/run_eval.py`
- Test: `evals/tests/test_retrieval_metrics.py`, `evals/tests/test_dataset.py`, `evals/tests/test_run_eval.py`

**Interfaces:**
- Produces: `Question.must_contain: tuple[str, ...] = ()`; `QuestionResult.complete: bool | None = None`; `contains_all(texts: list[str], needles: tuple[str, ...]) -> bool`; summary key `context_completeness` (report row `Context completeness`); manifest profile `"small"`; flag `--doc-type TYPE`; config key `doc_type`.

- [ ] **Step 1: Write the failing tests**

```python
# test_retrieval_metrics.py
def test_contains_all_needs_one_text_with_every_string():
    texts = ["| Mã | Xây dựng |\n| 5 | 1.280,4 |", "xây  dựng khác"]
    assert contains_all(texts, ("1.280,4", "XÂY DỰNG"))
    assert not contains_all(["Xây dựng", "1.280,4"], ("1.280,4", "Xây dựng"))

def test_context_completeness_ignores_questions_without_must_contain():
    # three answerable results with complete True, False, None
    assert summarize(results)["context_completeness"] == 0.5
```

In `test_dataset.py`: `test_small_profile_uses_slides_rules` (3 local 25-page PDFs, 14/3/3 questions with `must_contain` → no problems); `test_small_profile_requires_must_contain` (one answerable question without it → a problem naming that question); `test_load_questions_reads_must_contain`.

In `test_run_eval.py`: `test_doc_type_flag_reaches_ingest_and_config` (`_Pipeline.ingest_document` receives `"general"`; `config["doc_type"] == "general"`); `test_complete_uses_section_path_and_top_5_of_the_right_document` (a needle in the section path counts; a sixth hit or another document's chunk does not); `test_reuse_index_refuses_another_doc_type`.

- [ ] **Step 2: Run them.** From `evals/`: `../ai/.venv/Scripts/python.exe -m pytest tests -q` → the new tests FAIL.

- [ ] **Step 3: Implement**
  - `contains_all`: NFC, `casefold()`, runs of whitespace collapsed to one space, on both sides; true if one text contains every needle.
  - `complete` = `contains_all` over `section_path + "\n" + text` of the hits in the top 5 that belong to a ground-truth document; `None` when the question has no `must_contain`.
  - Profile `"small"` applies the `slides` rules, and also requires `must_contain` on answerable and confusable questions.
  - `--doc-type`: choices from `get_args(DocType)`, passed as `doc_type` to `pipeline.ingest_document` for every document in the run.
  - `--reuse-index` also refuses when the stored `doc_type` differs.
  - Each record stores `complete`.

- [ ] **Step 4: Run.** The same command → all pass. `../ai/.venv/Scripts/python.exe -m ruff check .` → clean.
- [ ] **Step 5: Commit** `evals: add context completeness and forced document type`.

---

### Task 2: `eval-t5` and `eval-t6` (user reviews the questions)

**Files:**
- Modify: `evals/datasets/manifest.json`, `evals/datasets/questions.jsonl`, `evals/datasets/README.md`, `evals/README.md`

**Interfaces:**
- Consumes: profile `"small"`, `must_contain` (Task 1).
- Produces: tenants `eval-t5` (`t5-d1..3`, procedures) and `eval-t6` (`t6-d1..3`, reports), 20 questions each.

- [ ] **Step 1: Choose 3 PDFs per tenant.** Look in `data/raw/` for the user's files first. Otherwise use public Vietnamese PDFs from an official publisher. Requirements: ≥ 20 pages, a text layer, terms that allow this use.
  - `t5` together covers `Bước N` steps, `1. 2. 3.` steps, and steps laid out as a table.
  - `t6` includes one financial statement with borderless tables.
  - Check the text layer with `pymupdf` (median words per page > 50) and look at rendered pages. Do not accept a scan.
- [ ] **Step 2: Add them to the manifest** with `"profile": "small"`, `url` or `path`, `license`, `sha256` (from `tools/build_corpus.py --print-hashes`) and `language`. Run `tools/build_corpus.py` → every checksum passes.
- [ ] **Step 3: Check that the parser sees the tables of `t6`.** Compare `markdown_pages` output with the rendered pages for 5 table pages per document. If the borderless statement yields no `|` lines, **stop and report to the user**; do not change the parser (spec, Risks).
- [ ] **Step 4: Write 20 questions per tenant:** 14 answerable, 3 confusable, 3 no-answer.
  - `must_contain` for a table: the value and its column name. For a procedure: key words of the step and the procedure name. Copy strings from the PDF text, not from chunker output.
  - At least 8 answerable `t6` questions target rows below the first 256 tokens of a table, and at least 4 of those a table continuing from the previous page, if the documents have them.
  - At least 6 answerable `t5` questions target a step in the second half of a procedure longer than 448 tokens, if the documents have them.
- [ ] **Step 5: Validate.** `../ai/.venv/Scripts/python.exe -m pytest tests -q`, then `run_eval.py --label smoke-t56 --tenant eval-t5 --tenant eval-t6 --doc-type general --limit 1` → exits 0.
- [ ] **Step 6: STOP. The user reviews the sources and the 40 questions.** Apply their corrections. After this, questions do not change; a later change must be reported with its reason.
- [ ] **Step 7: Commit** `evals: add procedure and report tenants`.

---

### Task 3: Tables

**Files:**
- Create: `ai/src/docite_ai/chunking/tables.py`
- Modify: `ai/src/docite_ai/chunking/text.py`
- Test: `ai/tests/chunking/test_tables.py`

**Interfaces:**
- Consumes: `_blocks`, `MARKUP`, `split_text` (`general.py`); `Piece`, `count_tokens`, `truncate_to_tokens` (`text.py`).
- Produces (`Table` and `Element` live in `text.py`, so `general.py` can use them without importing `tables.py`, which imports `general.py`):

```python
@dataclass(frozen=True)
class Table:
    title: str            # "" if absent
    unit: str             # unit and period lines, joined with "; "; "" if absent
    columns: list[str]
    rows: list[list[str]]

@dataclass(frozen=True)
class Element:
    page: int
    level: int            # heading level; 0 for text and tables
    text: str             # "" for a table
    table: Table | None = None

def table_runs(markdown: str) -> list[list[str]]: ...            # runs of ≥ 3 consecutive "|" lines
def read_elements(md_pages: list[tuple[int, str]]) -> list[Element]: ...
def chunk_table(table: Table, page: int, section_path: str, target: int) -> list[Piece]: ...
```

- [ ] **Step 1: Write the failing tests.** Fixtures are short markdown strings. `COLS = "|Mã|Xây dựng|\n|---|---|\n"`.

```python
def test_every_row_group_repeats_title_unit_and_columns():
    # "Bảng 2. Năng suất" and "Đơn vị tính: triệu đồng" above a 60-row table; target 128
    assert len(pieces) > 1
    assert all(p.text.startswith("Bảng 2. Năng suất\nĐơn vị tính: triệu đồng\n| Mã | Xây dựng |") for p in pieces)
    assert all(count_tokens(p.text) <= 128 for p in pieces)
    assert data_rows(pieces) == all_rows      # no row lost, split, repeated or reordered

def test_table_that_fits_target_stays_whole(): ...            # one piece
def test_title_inside_first_row_becomes_title():
    md = "|**Bảng 3.36 PRP 14**||\n|---|---|\n|**A**. Tác nhân|**B**. Nhóm|\n|Sinh học|B|"
    assert (t.title, t.columns, t.rows) == ("Bảng 3.36 PRP 14", ["A. Tác nhân", "B. Nhóm"], [["Sinh học", "B"]])

def test_continuation_inherits_columns_and_restores_first_row():
    # page 1 ends with a table [Mã, Xây dựng]; page 2 starts with "|5|1.280,4|\n|---|---|\n|10|997,4|"
    assert second.columns == ["Mã", "Xây dựng"] and second.rows == [["5", "1.280,4"], ["10", "997,4"]]

def test_continuation_drops_a_repeated_column_row(): ...      # page 2 repeats the names: not a data row
def test_continuation_across_three_pages(): ...
def test_continuation_skips_running_header_and_tiep_theo(): ...  # header lines on ≥ 3 pages; "Bảng 2 (tiếp theo)"

@pytest.mark.parametrize("between", ["## Mục mới", "Bảng 3. Khác", "Một đoạn văn bình thường."])
def test_continuation_is_blocked(between): ...                # page 2 keeps its own column names
def test_continuation_needs_equal_column_count(): ...
def test_continuation_needs_consecutive_pages(): ...

def test_oversized_row_is_split_by_cell_with_column_names():
    # one row whose cells have 20, 300 and 700 tokens, target 448
    assert all(count_tokens(p.text) <= 448 for p in pieces)
    assert all("Kho hàng" in p.text for p in pieces)          # first cell repeated
    assert all(any(f"{c}: " in p.text for c in ("Hành động", "Hồ sơ")) for p in pieces)

def test_long_repeated_part_is_capped():
    # title 60 tokens, unit 40, columns 100 → unit dropped, then title
    # columns alone 300 tokens → repeated part ≤ 128, every piece still holds a data row
def test_irregular_rows_keep_every_cell(): ...                # rows with 1 and 4 cells under 2 columns
def test_table_without_data_rows_is_one_chunk(): ...
def test_escaped_pipe_and_br_in_cells():
    # r"|a\|b|c<br>d|" → ["a|b", "c d"]
def test_chunk_records_its_own_page_only(): ...               # page_number == page_end == page
def test_running_header_lines_are_dropped_but_other_text_is_kept(): ...
def test_two_line_pipe_run_is_text_not_a_table(): ...
```

- [ ] **Step 2: Run.** From `ai/`: `.venv/Scripts/python.exe -m pytest tests/chunking/test_tables.py -q` → FAIL (module missing).

- [ ] **Step 3: Implement `read_elements`**
  - Text outside tables goes through `_blocks`, so its text equals what `general` produces. Cells are cleaned the same way (`MARKUP` removed, `<br>` → space).
  - Title pattern, any case: a line starting with `Bảng`, `Biểu`, `Phụ lục` or `Table`, then a number. Unit pattern, any case: a line containing `Đơn vị tính`, `Đơn vị:`, `ĐVT` or `Unit:`, or starting with `Kỳ`, `Tại ngày` or `Cho năm`. Search the 5 non-blank lines above the table, stopping at another table. Matched text lines move into the `Table`. A matching heading supplies the title and also stays a heading.
  - If the first row matches the title pattern once its cells are joined with a space, it is the title and the next row holds the columns.
  - **Running lines:** a line among the first or last 3 non-blank lines of a page that, with digits removed, is empty or appears in that position on ≥ 3 pages. They are dropped from the elements.
  - **Continuation:** the previous page is `page − 1` and its last element after dropping running lines is a table; the current page's first element is a table with the same cell count in its first row; the only text allowed before it is a title line containing `tiếp theo`. Then inherit title, unit and columns. The page's first row becomes a data row unless it equals the inherited columns.

- [ ] **Step 4: Implement `chunk_table`**
  - Repeated part: title, unit, `| a | b |`, one per line. While over 128 tokens: drop the unit, then the title, then `truncate_to_tokens` the column line.
  - Rows are written `| a | b |`; the `|---|` line is not stored.
  - Add rows while the text stays ≤ `target`; always at least one row. If repeated part + one row > 448, close the open chunk and split that row by cell: title, first cell cut to 32 tokens, then `Tên cột: nội dung` lines for the other non-blank cells, packed up to 448. A cell that cannot fit goes through `split_text`, with its column name (cut to 32 tokens) on every part. A cell without a column name is written alone.

- [ ] **Step 5: Run** the file's tests → PASS, then `-m pytest tests -q` and `-m ruff check src tests` → clean.
- [ ] **Step 6: Commit** `ai: parse markdown tables and cut them between rows`.

---

### Task 4: `report` chunker

**Files:**
- Create: `ai/src/docite_ai/chunking/report.py`
- Modify: `ai/src/docite_ai/chunking/general.py`
- Test: `ai/tests/chunking/test_general.py`, `ai/tests/chunking/test_report.py`

**Interfaces:**
- Consumes: `Element`, `read_elements`, `chunk_table` (Task 3).
- Produces: `chunk_report(md_pages: list[tuple[int, str]], max_tokens: int, table_target: int) -> list[Piece]` in `report.py`; `pack_elements(elements: Iterable[Element], max_tokens: int, on_table: Callable[[Element, str], list[Piece]] | None = None) -> list[Piece]` in `general.py`. `on_table` receives the element and the current section path.

- [ ] **Step 1: Snapshot today's `general` output, before editing.** Write a scratch script in `evals/.work/` that saves `[(text, page_number, page_end, section_path)]` of `chunk_general(markdown_pages(…), 256)` for `t1-mix`, `t2-d3` and `t2-d2` to JSON. Run it in the background (about 6 minutes of parsing). Also save each document's `markdown_pages` output, so Step 5 does not parse again.
- [ ] **Step 2: Write the failing tests**

```python
def test_report_without_tables_equals_general():
    md = [(1, "# A\n\nmột\n\n## B\n\nhai"), (2, "ba")]
    assert chunk_report(md, 256, 448) == chunk_general(md, 256)

def test_prose_and_table_never_share_a_chunk():
    # "# Kết quả", a paragraph, a table, a paragraph → 3 pieces, all with section_path "Kết quả"

def test_heading_directly_above_table_is_kept_in_the_path_only():
    # "## Phụ lục" then a table: no heading-only piece; the table's path is "Phụ lục"
```

- [ ] **Step 3: Implement.** Move the body of `chunk_general` into `pack_elements`; `chunk_general` feeds it `_blocks` output and passes no `on_table`. On a table element: flush the draft if it has body text, discard a heading-only draft, then append `on_table(element, path)`.
- [ ] **Step 4: Run** `-m pytest tests/chunking -q` → PASS.
- [ ] **Step 5: Prove `general` is unchanged.** Rerun the scratch script on the saved markdown and compare with the Step 1 JSON → identical for all 3 documents. Record the piece counts in the task report.
- [ ] **Step 6: Commit** `ai: add the report chunker`.

---

### Task 5: `procedure` chunker

**Files:**
- Create: `ai/src/docite_ai/chunking/procedure.py`
- Test: `ai/tests/chunking/test_procedure.py`

**Interfaces:**
- Consumes: `read_elements`, `chunk_table`, `pack_elements`, `split_units`, `split_text`.
- Produces: `chunk_procedure(md_pages: list[tuple[int, str]], max_tokens: int, prose_max_tokens: int, table_target: int) -> list[Piece]`; `STEP_LINE: re.Pattern[str]` (multiline; group 1 = the number), used by detection in Task 6.

- [ ] **Step 1: Write the failing tests**

```python
def test_procedure_that_fits_is_one_chunk_without_range():
    assert [p.section_path for p in pieces] == ["Quy trình hoàn tiền"]

def test_long_procedure_is_cut_between_steps():
    # intro + 9 steps of ~120 tokens, max 448
    assert all(count_tokens(p.text) <= 448 for p in pieces)
    assert pieces[0].section_path == "Quy trình hoàn tiền › Bước 1–3" and "Mục đích" in pieces[0].text
    assert starts_of_steps(pieces) == list(range(1, 10))      # each step starts in exactly one piece, numbers kept

def test_single_step_group_has_no_range(): ...                # "› Bước 4"
def test_oversized_step_is_split_and_every_part_names_it(): ...  # all paths end "› Bước 2"
def test_step_marked_as_heading_is_a_step():
    # "# Quy trình A\n\n## Bước 1: Nhận\n\n…\n\n## Bước 2: Duyệt" → one procedure, path "Quy trình A"
def test_heading_below_a_step_heading_belongs_to_the_step(): ...
def test_numbered_lines_are_steps_only_when_rising_from_one():
    # "1. … 2. … 3. …" → steps; "3. … 5. …" → no steps; a lone "1." → no steps
def test_numbers_inside_buoc_steps_are_content(): ...         # "Bước 1", "1. a", "2. b", "Bước 2" → 2 steps
def test_sub_steps_stay_with_their_parent(): ...              # 4.1, 4.2, a) never start a chunk while step 4 fits
def test_step_reference_is_not_a_step():
    # a line "Bước 3 ở trên phải hoàn thành trước" inside step 5 does not start a step
def test_new_heading_starts_a_new_procedure(): ...            # numbering restarts; no chunk crosses the heading
def test_table_inside_a_step_gets_its_path(): ...             # "Quy trình A › Bước 2"
def test_procedure_without_steps_equals_general(): ...        # same pieces as chunk_general(md, 256)
def test_words_are_not_lost(): ...                            # over a document with headings, intro, steps, no tables
```

- [ ] **Step 2: Run** `-m pytest tests/chunking/test_procedure.py -q` → FAIL.
- [ ] **Step 3: Implement**
  - `STEP_LINE`, any case: line start, up to 6 non-word characters, `Bước` or `Step`, a number, then a `:`, `.`, `)`, `-`, `–` or `—`, the end of the line, or a space and an uppercase letter.
  - A heading starts a new section, unless it matches `STEP_LINE` or is deeper than the current step's heading. Those headings are lines of the current section and do not enter the path. A section with a heading and no body joins the next section's text, as in `general`.
  - Within a section: if any line matches `STEP_LINE`, those lines are the steps. Otherwise take lines `N.` or `N)` where N starts at 1 and rises by 1; at least 2 are needed.
  - No steps: `pack_elements` with `prose_max_tokens`. With steps: one piece if the section's text fits `max_tokens`; otherwise pack whole steps, with the text before the first step in the first group if it fits, else as its own piece without a range.
  - Range label is always `Bước a` or `Bước a–b` (en dash), also for English documents.
- [ ] **Step 4: Run** the tests → PASS; full `ai` tests and Ruff → clean.
- [ ] **Step 5: Commit** `ai: add the procedure chunker`.

---

### Task 6: Types, detection and dispatch

**Files:**
- Modify: `ai/src/docite_ai/types.py`, `ai/src/docite_ai/config.py`, `ai/src/docite_ai/chunking/detect.py`, `ai/src/docite_ai/chunking/__init__.py`, `evals/run_eval.py`
- Create: `evals/tools/type_shares.py`
- Test: `ai/tests/chunking/test_detect.py`, `ai/tests/chunking/test_chunk_document.py`, `evals/tests/test_run_eval.py`

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces: `DocType = Literal["legal", "procedure", "report", "slides", "general"]`; `detect_doc_type(pages) -> DocType` (never returns `report`); `is_report(md_pages: list[tuple[int, str]]) -> bool`; config `procedure_max_tokens: int = 448`, `table_target_tokens: int = 448`; flag `--table-target-tokens`.

- [ ] **Step 1: Write the failing tests**

```python
def test_step_lines_on_enough_pages_is_procedure(): ...       # 3 "Bước N:" lines on 3 of 10 pages
def test_two_step_lines_are_not_enough(): ...                 # "general"
def test_steps_on_too_few_pages_is_general(): ...             # 5 lines on 1 of 20 pages
def test_legal_wins_over_procedure(): ...
def test_numbered_lists_alone_are_general(): ...

def test_is_report_at_40_percent(): ...                       # 4 of 10 pages True; 3 of 10 False; [] False

def test_markdown_is_parsed_at_most_once(monkeypatch): ...    # auto-detected report: markdown_pages called once
def test_legal_document_never_parses_markdown(monkeypatch): ...
def test_auto_detects_report_and_dispatches(): ...            # chunk_document(...)[2] == "report"
def test_forced_general_ignores_tables(): ...                 # doc_type="general" on the same PDF → "general"

def test_header_keeps_procedure_name_and_step_range():
    header = build_header(LONG_TITLE, "Phần một › Quy trình hoàn tiền cho khách hàng › Bước 4–7")
    assert header.endswith("Quy trình hoàn tiền cho khách hàng › Bước 4–7") and count_tokens(header) <= 48

async def test_table_and_step_chunks_fit_512(recorder): ...   # a 448-token table chunk and step chunk with a 48-token header
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**
  - `detect_doc_type`: after `legal` and `slides`, return `procedure` for ≥ 3 `STEP_LINE` matches on ≥ 20% of pages.
  - `is_report`: `table_runs` is non-empty on ≥ 40% of pages, blank pages counted.
  - `chunk_document`: with no override and `general` detected, parse the markdown and switch to `report` if `is_report`. Reuse that markdown for chunking.
  - `build_header`: a last level matching `Bước \d+(–\d+)?` is one unit with the level before it. When title + unit exceeds 48 tokens, shorten the title first, then the procedure name; never the range.
  - `--table-target-tokens` (1..448) overrides the config like `--general-max-tokens`; `--reuse-index` refuses when it differs.
- [ ] **Step 4: Run** all `ai` and `evals` tests and Ruff → clean. `test_eval_corpus_is_classified_as_measured` must still pass, extended with `t5-*` as measured in Step 5.
- [ ] **Step 5: Measure shares.** `evals/tools/type_shares.py [document_id …]` prints pages, table-page share, step-line count and step-page share, using `table_runs` and `STEP_LINE`. Run it in the background on `t1-mix`, `t2-mix`, `t3-mix`, `t4-d1`, `t4-d2`, `t5-*` and `t6-*`. The other ten are in the spec.
- [ ] **Step 6: Fix the thresholds.** Keep 20% and 40% if no `t1`–`t4` document changes type except `t3-d1` (and `t3-mix` if it passes 40%). Otherwise move the threshold to the middle of the gap and record it. A `t5`/`t6` document that is not detected is reported, not forced by lowering a threshold into the `t1`–`t4` range.
- [ ] **Step 7: Commit** `ai: detect and dispatch procedure and report documents`.

---

### Task 7: Prompt context and "Điều" forms

**Files:**
- Modify: `ai/src/docite_ai/pipeline.py`, `ai/src/docite_ai/chunking/detect.py`, `ai/src/docite_ai/chunking/legal.py`
- Test: `ai/tests/test_pipeline_document_scope.py`, `ai/tests/chunking/test_legal.py`, `ai/tests/chunking/test_detect.py`

- [ ] **Step 1: Write the failing tests**

```python
async def test_context_shows_section_path(monkeypatch):
    # fake AsyncGroq records messages; one hit with a path, one without
    assert "[a.pdf, Quy trình hoàn tiền › Bước 4–7, trang 1]\n" in user_message
    assert "[b.pdf, trang 2]\n" in user_message

@pytest.mark.parametrize("line", ["Điều 1: Phạm vi", "ĐIỀU 1. PHẠM VI", "ĐIỀU 1: PHẠM VI"])
def test_article_forms_are_boundaries(line): ...              # chunk_legal: path ends with the line; detected as legal

def test_lowercase_dieu_is_text(): ...                        # "điều 5. Trường hợp" at a line start is not a boundary
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** The label is `[{filename}, {section_path}, trang {n}]`, without the path when it is empty. In both article patterns: `(?:Điều|ĐIỀU)` and `[.:]`.
- [ ] **Step 4: Run** all `ai` tests → PASS. `test_corpus_legal_documents_chunk_by_article` must pass unchanged: the two laws keep their chunks.
- [ ] **Step 5: Commit** `ai: show section paths to the model and accept more Điều forms`.

---

### Task 8: Gate (user decides on the result)

**Files:**
- Modify: `ai/src/docite_ai/config.py` (`table_target_tokens`); on failure, whatever the failed label added

- [ ] **Step 1: Run, one at a time, in the background** (from `evals/`, each `run_eval.py --label … --tenant …`):

| Label | Tenant | Options |
|---|---|---|
| `p3-t5-general` | `eval-t5` | `--doc-type general` |
| `p3-t5-procedure` | `eval-t5` | `--doc-type procedure --table-target-tokens 448` |
| `p3-t6-general` | `eval-t6` | `--doc-type general` |
| `p3-t6-report-128` | `eval-t6` | `--doc-type report --table-target-tokens 128` |
| `p3-t6-report-448` | `eval-t6` | `--doc-type report --table-target-tokens 448` |

- [ ] **Step 2: Choose the table target** on `eval-t6`: higher context completeness, then higher Recall@5, then 448. If 128 wins, rerun `p3-t5-procedure` with 128.
- [ ] **Step 3: Apply the gate** to each label: Recall@5 ≥ `general` **and** context completeness > `general`.
- [ ] **Step 4: Inspect every question whose completeness differs** between the two arms. Confirm that the reason is the chunking, not a wrong `must_contain`.
- [ ] **Step 5: STOP. Report to the user:** both metrics as counts out of 17 (one question ≈ 6 points), the differing questions, and pass or fail per label. The user confirms before Task 9.
- [ ] **Step 6: If a label fails,** remove it from `DocType`, detection, dispatch and config, and delete its chunker and tests. `tables.py` stays if either label ships. Later tasks then use the remaining types only.
- [ ] **Step 7: Commit** `ai: fix the table target from the eval` (and any removal).

---

### Task 9: Database, API and web

Use only the labels that passed Task 8. The code below assumes both did.

**Files:**
- Create: `apps/api/app/db/migrations/versions/20261221_0011_document_types.py` (revision `20261221_0011`, down revision `20261130_0010`)
- Modify: `apps/api/app/models/document.py`, `apps/web/src/lib/types.ts`, `apps/web/src/pages/DocumentsPage.tsx`, `docs/api-contract.md`
- Test: `apps/api/tests/unit/test_schema.py`, `apps/api/tests/integration/test_document_type.py`

- [ ] **Step 1: Write the failing tests**
  - `test_document_type_columns_accept_only_known_types` expects `["legal", "procedure", "report", "slides", "general"]`.
  - `test_upload_and_patch_accept_new_types`, parametrized on `procedure` and `report`: upload stores the value; `PATCH` returns 200 and schedules one re-ingest. `test_database_rejects_unknown_type` stays as it is.
- [ ] **Step 2: Run** from `apps/api/`: `.venv/Scripts/python.exe -m pytest tests/unit/test_schema.py tests/integration/test_document_type.py -q` → FAIL.
- [ ] **Step 3: Migration and model.** Upgrade drops and recreates `ck_documents_doc_type` and `ck_documents_chunk_method` with the five values. Downgrade first sets `procedure` and `report` to NULL in both columns, then restores the three-value constraints.
- [ ] **Step 4: Apply and check.** `-m alembic upgrade head`, `-m alembic check` → no difference. Check the downgrade as SQL only: `-m alembic downgrade 20261221_0011:20261130_0010 --sql`. Do not run it against the development database.
- [ ] **Step 5: Run** the full API tests, `-m ruff check .` → clean.
- [ ] **Step 6: Web.** Extend `DocType` and add the two labels to `DOC_TYPE_LABELS` in the P1 order (object order is menu order). Run `npm run lint` and `npm run build` → clean. Open the documents page as admin and as member, at desktop and 375 px width: the menu shows six entries in order, a row shows `Tự động · Báo cáo / tài liệu nhiều bảng`, and the longer labels do not break the table.
- [ ] **Step 7: Update `docs/api-contract.md`** (both places that list the values).
- [ ] **Step 8: Commit** `api, web: add procedure and report document types`.

---

### Task 10: Letter-case test, full run, re-ingest and report

**Files:**
- Modify: `ai/src/docite_ai/config.py`, `ai/src/docite_ai/pipeline.py`, `evals/run_eval.py`, `docs/DECISIONS.md`, `docs/superpowers/plans/2026-11-21-roadmap-phases-0-3.md`
- Create: `docs/reports/phase-2b-procedure-report-chunking.md`
- Test: `ai/tests/test_pipeline_document_scope.py`

- [ ] **Step 1: Temporary flag.** `AI_CONFIG.embed_lowercase: bool = False`; when true, the passage text (header and chunk) and the query are lowercased just before `_embedder.embed`. Runner flag `--embed-lowercase`; `--reuse-index` refuses when it differs. Test: stored text keeps its case while both embedded texts are lowercase.
- [ ] **Step 2: Set `chunker_version = 3`.** Run two full evals with automatic detection, one after the other: `p3-full`, then `p3-full-lower --embed-lowercase`. Each covers about 2,200 pages plus `t5` and `t6`; Phase 2 measured 87–97 s per 100 pages.
- [ ] **Step 3: Decide the letter case (P14).** Adopt lowercase only if Recall@5 is lower on no tenant and overall MRR is higher. Either way delete the flag: the behavior becomes unconditional or disappears.
- [ ] **Step 4: Check for regressions** on the chosen run: Recall@5 `t1` ≥ 0.875, `t2` ≥ 1.000, `t3` ≥ 0.969, `t4` ≥ 1.000; leaks 0; `t3-d1` ingest ≤ 600 s. A miss **stops** the task: report the failing questions to the user.
- [ ] **Step 5: Full checks.** `ai`, `evals` and API tests; Ruff in all three; `alembic check`; `npm run lint`; `npm run build`. Record the actual output.
- [ ] **Step 6: Documents.** Report (objectives, implementation, evidence, measured results, unresolved risks, next decisions); `docs/DECISIONS.md` chunking row; a roadmap line. The report states the thin sample sizes, detection results on `t5`/`t6`, and the letter-case result.
- [ ] **Step 7: STOP. Ask the user before re-ingesting the development database.** Then: stop the API, `scripts/reingest_all.py --dry-run`, `scripts/reingest_all.py`, `--dry-run` again → 0 left. Start the API and ask one question about a table and one about a step.
- [ ] **Step 8: Commit** `docs: phase 2b report and decisions`.
