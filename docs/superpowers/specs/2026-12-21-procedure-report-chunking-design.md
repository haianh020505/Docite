# Procedure and report chunking — design

Date: 2026-12-21. Status: approved by the user on 2026-12-21, including P13 and P14 (both decided
after the two grilling rounds). Amended with the user's approval on 2026-12-22, before the gate
ran: P15 and `column_name`.

**After the gate (2026-12-22) the user dropped `procedure`.** The shipped types are `legal`, `report`,
`slides` and `general`. P7, P8 and every `procedure` part below describe what was tested, not what
ships. Result: `docs/reports/phase-2b-procedure-report-gate.md`.
Extends `2026-11-30-doc-type-chunking-design.md` ("Phase 2 spec"). Replaces its T1 (three types), T3
(detection) and the non-goal on repeated table headers. Everything else there still holds.
Vocabulary: `GLOSSARY.md`.

## Why

Phase 2 cut the type list to three because each label must select a different chunker. Two kinds of
document that organizations upload are served badly by the `general` chunker:

- **Tables.** `general` treats a table as a paragraph. Over 256 tokens it is cut between rows and
  only the first chunk keeps the column names. In `t3-d1` (food-safety handbook, 424 pages), 164 of
  439 tables are over 256 tokens.
- **Procedures.** Steps are packed by token count, so a step can be cut in half and no chunk says
  which steps it holds.

This adds one type for each, with its own chunking method.

## Goals

- Every chunk of a `report` table can be read alone: it carries the column names, plus the table
  title and unit or period when the document states them next to the table.
- A `procedure` chunk holds whole steps, and says which procedure and which steps.
- Both are proven against `general` on the same documents before the label ships.

## Non-goals

- Changing how `general` cuts anything, including tables. An admin can switch a document to `report`.
- Overlap, semantic chunking, small-to-big.
- LLM-based (agentic) chunking. Reopen only if an eval shows documents without headings retrieve
  clearly worse, and then only for those documents.
- OCR; rejoining a wide table whose columns continue on the facing page (`t3-d1` has these).
- Other Phase 2 follow-ups, except the "Điều" forms in P12.

## Anti-goals

- A label that changes nothing, or that ships without beating `general` (P10).
- Any LLM call during ingestion.
- A required choice at upload. "Tự động nhận diện" stays the default.

## Decisions

| # | Decision |
|---|---|
| P1 | Five types. New: `procedure` ("Quy trình / hướng dẫn nghiệp vụ") and `report` ("Báo cáo / tài liệu nhiều bảng"). Menu order: Tự động nhận diện, `legal`, `procedure`, `report`, `slides`, `general` |
| P2 | Tables in `report` and `procedure` are cut between rows. Every chunk repeats the title, unit/period and column names, in the **stored** text, so the answering model sees them too |
| P3 | `general` keeps its current table behavior |
| P4 | Row-group size is chosen by eval: packing target 128 or 448 tokens |
| P5 | A table that continues on the next page reuses the earlier column names |
| P6 | A row over budget is split by cell, written `Tên cột: nội dung` |
| P7 | A procedure is one chunk if it fits 448 tokens; otherwise it is cut between steps, keeping the original step numbers. The section path ends with the step range |
| P8 | A step starts at a `Bước N` / `Step N` line, or at `1.`, `2.`, `3.` rising by one under one heading |
| P9 | Detection order: `legal` → `slides` → `procedure` → `report` → `general`, with provisional thresholds |
| P10 | A new label ships only if it passes the gate below. The result may be four labels, or three |
| P11 | `chunker_version` → 3; every ready document is re-ingested with the existing script |
| P12 | `legal` also accepts `Điều N:` and uppercase `ĐIỀU N.` / `ĐIỀU N:` as boundaries, in detection and in the chunker. Lowercase `điều N` stays text: it is how a sentence cites an article |
| P13 | The answer prompt shows each chunk's section path (see "Prompt context") |
| P14 | Stored text keeps its original case. An eval decides whether passages and queries are lowercased **only for embedding** (see "Letter case") |
| P15 | Column names printed over several rows (a group name above its columns) are joined into one row |

## Evidence

| Choice | Source | What it supports, and its limits |
|---|---|---|
| Rows with repeated column names | [arXiv 2408.17008](https://arxiv.org/pdf/2408.17008) (Ericsson, 278 questions) | Row chunks beat whole-table chunks; repeated headers helped with most embedders. English telecom documents |
| Unit and period in each chunk | [arXiv 2608.06305](https://arxiv.org/pdf/2608.06305) | Chunks without a unit fell from 18.0% to 0.3%; about 28% still had no fiscal year. One document |
| Counter-evidence | [arXiv 2604.12047](https://arxiv.org/pdf/2604.12047) (ICSE-SEIP 2026) | Structure-driven chunkers gave no consistent gain over sentence splitting. Repeated headers not tested |
| Cutting on document structure | [arXiv 2603.24556](https://arxiv.org/pdf/2603.24556) (60 enterprise documents, including safety procedures) | MRR 0.644 vs 0.589 for recursive splitting, but lower F1 |
| Keeping steps whole | none found that isolates it | An engineering judgment, so `procedure` is the likelier label to fail the gate |

No source tests Vietnamese text with e5-small and chunks under 512 tokens. The gate decides.

## Design

### Shared table chunking (`report`, `procedure`)

Input is the page markdown `general` already uses (`markdown_pages`). A table is a run of at least
three `|` lines.

- **Column names:** the table's first row. If that row holds the title (`Bảng N …`, possibly split
  across cells), it is the title and the next row holds the column names.
- **Column names over several rows (P15):** while the first row has blank cells, the rows below it
  are joined to it column by column, up to 4 rows in all and only above the first row that holds a
  number (a year is not one). A table without numbers is left alone, because names and data look the
  same there. A row with only its first cell filled is a group label, not column names. A row with
  another number of cells ends the names.
- **Title and unit/period:** taken from the lines just above the table (`Bảng N`, `Biểu N`,
  `Phụ lục N`, `Đơn vị tính`, `Kỳ`, `Tại ngày` and similar). Absent means omitted, never guessed.
- **Repeated part:** title, unit/period, column names; at most 128 tokens. When longer, drop
  unit/period first, then the title; column names are cut last.
- **Packing:** consecutive whole rows up to the target (P4), repeated part included. At least one
  row per chunk, and never more than 448 tokens. A table that fits the target stays whole.
- **Continuation (P5):** the table is the first on its page, has the same number of columns as the
  last table of the previous page, and only running header, footer or page-number lines lie between
  them. A heading or a `Bảng N` line in between blocks it, unless that line says "tiếp theo". The
  parser presents the first row of such a table as column names. If it repeats the earlier names it
  is dropped; otherwise it is restored as a data row. `t2-d2` pages 63–64 are a real case.
- **Oversized row (P6):** used when the repeated part plus one row exceeds 448 tokens. Each part
  has the title, unit and period, the row's first cell (at most 32 tokens), then `Tên cột: nội dung`
  for the cells that fit. A single cell that is still too long is split by `split_text`, with its column name on
  every part.
- **Pages:** a table chunk never spans pages, so its citation is exact.
- Prose and tables never share a chunk.

### `report`

Tables as above. Prose goes through the `general` rules with the same 256-token budget. Section
path: enclosing headings, as in `general`.

### `procedure`

- A **procedure** is everything under one heading. A `Bước N` line that the parser marks as a
  heading is a step, not a new procedure. Other numbered headings (`1. Mục đích`) stay headings.
- **Steps (P8):** if a heading has any `Bước N` / `Step N` lines, only those start steps. Otherwise
  use lines `1.`, `2.`, `3.` that start at 1 and rise by one. Sub-steps (`4.1`, `a)`) and everything
  up to the next step belong to the current step.
- **Fits 448 tokens:** one chunk, section path without a step range.
- **Does not fit:** pack consecutive whole steps up to 448. Text before the first step joins the
  first group if it fits. Section path: `Quy trình hoàn tiền › Bước 4–7`, or `› Bước 4` for one step.
- **One step over 448:** split by `split_text`; every part keeps `› Bước N`.
- **No steps under a heading** (mục đích, phạm vi, trách nhiệm): `general` rules, 256 tokens.
- **Tables** use the shared table chunking and carry the section path of the step they sit in.
- `build_header` drops outer levels first when a header exceeds 48 tokens. For a path ending in a
  step range it must keep the procedure name and the range together.

### Detection

The first match wins. `legal`, `slides` and `procedure` read plain page text; only `report` needs the
markdown, which `report`, `procedure` and `general` parse anyway. The markdown is parsed at most once
per document.

| Type | Rule |
|---|---|
| `legal`, `slides` | unchanged, plus the `Điều` forms in P12 |
| `procedure` | ≥ 3 lines starting with `Bước N` / `Step N`, on ≥ 20% of pages |
| `report` | a table on ≥ 40% of pages |

Measured on 10 of the 15 eval PDFs (2026-12-21):

- **Pages with a table:** `t3-d1` 66%; next highest 17% (`t2-d2`).
- **Pages with a step line:** highest 4% (`t1-d3`).
- **Numbered lines** (≥ 3 per page) appear on 93% and 86% of pages of the two laws. They are Khoản, so
  numbering alone never triggers `procedure`. Such documents need a manual choice.

Thresholds are fixed after measuring the new PDFs and the five unmeasured ones (three `mix`, two
decks). Condition: no existing eval PDF changes type, except `t3-d1`, and `t3-mix` if its table share
also passes.

### Prompt context (P13, new)

`answer_question` gives the model `[filename, trang N]` and the chunk text. The section path is used
only for embedding, so today the model would receive steps 4–7 without the procedure's name. Change
the label to `[filename, section path, trang N]`, leaving the path out when it is empty. This is one
line in `ai/src/docite_ai/pipeline.py` and applies to all types. It adds at most a short line per
chunk to the prompt.

### Letter case (P14, new)

Text is not lowercased before chunking or storage:

- The `legal` chunker uses case to tell a real `Mục 2` heading from the wrapped cross-reference
  "Mục 2 Chương này".
- Stored text is what citations and the answering model show, so names and codes (`HACCP`, `ISO`)
  must keep their case.

New title and step patterns (`Bảng N`, `Bước N`, `Đơn vị tính`) match any case.

e5-small is case-sensitive. Measured 2026-12-21 on made-up sentences: an all-caps heading scored
0.835 against its question and 0.868 lowercased, and took 24 tokens instead of 12. A normal-case
sentence barely changed (cosine 0.991 with its lowercase form). So lowercasing may help all-caps
headings, and is one extra eval run: lowercase both `passage:` and `query:` text on `t1`–`t6`, chunks
unchanged. Adopt it only if Recall@5 drops on no tenant and overall MRR rises; otherwise keep the
original case.

**Result (2026-12-22): adopted.** Recall@5 0.898 → 0.932 with no tenant lower, MRR 0.750 → 0.799.

### Storage, API, web

- `DocType` gains `procedure` and `report`. API validation follows it (`get_args`).
- One migration replaces the CHECK constraints `ck_documents_doc_type` and
  `ck_documents_chunk_method` with the five values. Downgrade sets the new values to NULL
  (automatic / unknown) before restoring the old constraints. No new columns.
- Endpoints, status codes and the tenant boundary are unchanged. Every Chroma operation stays
  tenant-filtered.
- Web: `DocType` in `types.ts` and `DOC_TYPE_LABELS` in `DocumentsPage.tsx`, in the P1 order.
- Docs: `docs/api-contract.md`, `docs/DECISIONS.md`, `GLOSSARY.md`, a report in `docs/reports/`.

### Rollout

Migrate, stop the API, run `scripts/reingest_all.py`, start the API. Each document is unsearchable
while it is re-ingested (87–97 s per 100 pages in Phase 2). Automatic documents are re-detected, so
their type may change; manual choices are kept.

## Evaluation

### Data

- `eval-t5` (procedures) and `eval-t6` (reports): 3 PDFs each. The user's own files in `data/raw/`
  if provided, otherwise public Vietnamese PDFs with source and license in the manifest. They need a
  text layer.
- `eval-t5` covers `Bước N` steps, `1. 2. 3.` steps and steps laid out as a table. `eval-t6` includes
  at least one financial statement with borderless tables.
- 20 questions each, reviewed by the user: 14 answerable, 3 confusable, 3 no-answer (the `eval-t4`
  mix). Dataset validation reuses the small-tenant rules of `eval-t4`.
- Answerable and confusable questions gain `must_contain`: the strings that make a chunk usable. For a
  table, the value and its row. For a procedure, the step's key text and the procedure name.
- Table questions (`eval-t6`) also gain `column_name`, the name of the value's column.

### Metrics

- **Recall@5** by page range, as in Phase 2.
- **Context completeness:** share of the 17 answerable and confusable questions where one top-5 chunk
  of a correct document contains every `must_contain` string in what the model is shown (section path
  and text). `column_name` must be in the text: a section path such as "Quyết toán ngân sách" holds
  the word without naming the column. Matching ignores case and repeated spaces.

### Gate (P10)

Each new type is compared with the same documents forced to `general`, both under the P13 prompt
format. The runner gains an option that forces one type for all documents of a run.

A label ships only if **both** hold:

1. Recall@5 is not lower than `general`.
2. Context completeness is higher than `general`.

With 17 questions, one question is about 6 points, so a one-question win is weak evidence and the
report must say so. If a label fails, it is removed from `DocType`, the migration and the UI before
release, and the result is reported to the user.

Row-group target: higher completeness on `eval-t6` wins, then Recall@5, then 448 (fewer chunks).

### No regressions

- Chunks of documents that stay `general` are identical to `chunker_version` 2.
- `t3` Recall@5 ≥ 0.969 (`phase2-g256-clean`), although `t3-d1` changes type.
- `t1`, `t2` and `t4` Recall@5 not lower than their Phase 2 runs (0.875, 1.000, 1.000).
- Cross-tenant leaks: 0.
- CPU gate: `t3-d1` ingests in ≤ 10 minutes on the dev laptop (440 s in Phase 2). A 128 target makes
  more chunks, so measure both.

## Left to the builder

Exact regexes, function and module names, internal shapes, and the name of the runner option.

## Risks

- **Borderless tables.** The parser may not see them, and then `report` neither detects nor repeats
  anything. Unmeasured until `eval-t6` exists. If it happens, stop and report before changing parser.
- **Scanned PDFs.** Many Vietnamese financial statements are scans; Docite has no OCR.
- **Thin thresholds.** `report` rests on one table-heavy document, `procedure` on none.
- **Wrong joins.** Two different tables with equal column counts on adjacent pages, with nothing
  between them, would be joined.
- **Merged cells.** A label spanning several rows appears only on the first; later row groups lose it
  (seen in `t2-d2`).
- **Parser errors in column names.** Text broken across cells is repeated as it was read. Joining rows
  does not repair a name cut in two ("Quyết" | "toán").
