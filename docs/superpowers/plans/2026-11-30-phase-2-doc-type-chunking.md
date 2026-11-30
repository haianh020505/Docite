# Phase 2 — Document-type chunking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 105-word page windows with chunking by Loại tài liệu (`legal` by Điều/Khoản, `slides` by page, `general` by heading/paragraph), embed each chunk with a `{title} › {section path}` header, auto-detect the type with an admin override, and prove the change in the eval.

**Architecture:** A new package `ai/src/docite_ai/chunking/` turns PDF bytes into `Piece`s (text, first/last page, section path) and a detected `DocType`; `pipeline.ingest_document` embeds `passage: {header}\n{text}` and stores plain text. The API stores `documents.doc_type` (override), `documents.chunk_method` (applied) and `chunks.section_path`, exposes the override on upload and on a new admin `PATCH`, and re-ingests one document when it changes. `chunker_version` 2 makes `scripts/reingest_all.py` re-chunk the existing library.

**Tech Stack:** PyMuPDF 2.0 (`fitz`), pymupdf4llm 2.0 (`to_markdown(page_chunks=True, use_ocr=False)`), FastEmbed e5-small tokenizer, ChromaDB, FastAPI + SQLAlchemy 2 async + Alembic, React 19 + TypeScript, pytest, Ruff.

**Spec:** `docs/superpowers/specs/2026-11-30-doc-type-chunking-design.md` (vocabulary: `GLOSSARY.md`).

## Global Constraints

- Types are exactly `legal`, `slides`, `general`; UI labels: `Văn bản pháp quy / quy chế / hợp đồng`, `Slide trình chiếu`, `Khác`, and `Tự động nhận diện` for no override.
- Every token count = e5-small tokenizer, **untruncated, no special tokens, no padding** (deep copy of FastEmbed's tokenizer with `no_truncation()` and `no_padding()`).
- Budgets: chunk ≤ 448 tokens (`legal`, `slides`); `general` ≤ `AI_CONFIG.general_max_tokens` (256 or 448, chosen in Task 9); header ≤ 48 tokens; `passage: ` + header + `\n` + chunk + special tokens ≤ 512.
- Detection: `legal` if ≥ 3 lines match `(?m)^\W{0,3}Điều\s+\d+[a-zđ]?\s*\.` **and** those lines sit on ≥ 20% of pages; `slides` if ≥ 80% of pages landscape **and** median words/page ≤ 120; else `general`.
- Page numbers are physical (blank pages count). All text NFC-normalized. `use_ocr=False` always.
- No overlap between chunks. No LLM call during ingestion. No new dependency except declaring `pymupdf4llm` (already installed).
- Every Chroma call keeps the `tenant_id` filter; `tenant_id` comes only from the JWT.
- Vietnamese user-facing strings: `Loại tài liệu không hợp lệ.` (422), `Chỉ đổi được loại của tài liệu đã sẵn sàng.` (409).
- `src-CustomGPT/` and `src-docite-temp/` are not touched. No commit/push unless the user asks (the Commit steps below run only with that permission). Never print `.env`.

## Review Focus

1. **Vectors from chunker 1 still in Chroma** (before `reingest_all.py` runs): search must not crash on missing `page_end`/`section_path` metadata → Task 5 test `test_search_defaults_metadata_of_chunker_1_vectors`.
2. **A type change that fails or is cut by a restart**: document stays `ready`, has no vectors, and must be picked up again → Task 6 test `test_patch_marks_document_outdated_so_failed_reingest_is_retried`.
3. **Admin forces `legal` on a PDF with no Điều lines** (or `slides` on a portrait PDF): must still produce chunks within budget, never zero chunks → Task 3 `test_legal_without_boundaries_still_chunks_within_budget`, Task 4 `test_slides_on_portrait_text_page_splits_within_budget`.
4. **Long title or deep section path**: embedded input must stay ≤ 512 tokens → Task 5 `test_embedded_input_fits_512_with_worst_case_header`.
5. **Pages with no text in the middle of a document** (scanned page, blank separator): page numbers stay physical, no empty chunk → Task 1 `test_read_pages_keeps_physical_numbers_for_blank_pages`, Task 4 `test_slides_skip_blank_pages_without_renumbering`.

## File structure

| File | Responsibility |
|---|---|
| `ai/src/docite_ai/chunking/__init__.py` | `chunk_document()` — read, detect/apply type, dispatch, title |
| `ai/src/docite_ai/chunking/text.py` | `Piece`, `Page`, token count/truncate, `read_pages()` |
| `ai/src/docite_ai/chunking/detect.py` | `detect_doc_type()` |
| `ai/src/docite_ai/chunking/general.py` | `split_text()` (shared oversized splitter), `chunk_general()` |
| `ai/src/docite_ai/chunking/legal.py` | `chunk_legal()` |
| `ai/src/docite_ai/chunking/slides.py` | `chunk_slides()` |
| `ai/src/docite_ai/{types,config,pipeline}.py`, `vectorstore/chromadb.py` | `DocType`, new `PageChunk` fields, config values, header + embed, metadata |
| `apps/api/app/db/migrations/versions/20261130_0010_document_type.py` | additive migration |
| `apps/api/app/models/{document,chunk}.py`, `workers/ingest_document.py`, `api/v1/documents.py` | columns, worker, upload field, PATCH |
| `apps/web/src/lib/{types,backendApi}.ts`, `pages/DocumentsPage.tsx` | type select at upload, per-row select |
| `evals/{dataset.py,run_eval.py,tools/threshold_sweep.py}`, `evals/datasets/{manifest.json,questions.jsonl}` | `eval-t4`, flags, `page_end` |

## Task order and dependencies

```text
T0 eval-t4 + baseline ──────────────────────────────┐
T1 text ─┬─ T2 detect ─┐                            │
         ├─ T3 general ┼─ T4 legal, slides ─ T5 pipeline ─ T6 API ─ T7 web
         │             │                     └──────────── T8 eval runner ─ T9 size choice ─ T10 re-ingest + report
```

T0 must run before T5 lands: its baseline is measured on chunker 1. T0 is **review-gated**: the user reviews the 20 questions before the baseline run. T7 is review-gated (UI interaction).

---

### Task 0: `eval-t4` slide corpus, questions and chunker-1 baseline

**Files:**
- Modify: `evals/dataset.py`, `evals/tools/build_corpus.py`, `evals/datasets/manifest.json`, `evals/datasets/questions.jsonl`, `evals/run_eval.py` (only `--tenant`)
- Test: `evals/tests/test_dataset.py`, `evals/tests/test_build_corpus.py`, `evals/tests/test_run_eval.py`

**Interfaces:**
- Produces: manifest tenant field `"profile": "slides"` (absent = current rules); document source `"path"` (repo-relative local file, alternative to `"url"`, still with `sha256`); `run_eval.py --tenant eval-t4` (repeatable; default all tenants); report `evals/reports/phase2-t4-baseline.{json,md}`.

Source decks (user-provided, git-ignored by `data/*`): `data/raw/Android_Basics_Compose_Unit_1.pdf` (64 pages, sha256 prefix `9a7758fd407dd1b4`), `…_Unit_2.pdf` (48, `370d0b699a90f578`), `…_Unit_3.pdf` (69, `0d68dfa1d82c3be2`). Full hashes via `--print-hashes`.

- [ ] **Step 1: Write the failing tests**

```python
def test_slides_profile_tenant_uses_slide_rules():
    # 2 decks of 20+ pages, no stitched doc, mix answerable 14 / confusable 3 / no_answer 3
    assert validate(slides_manifest(pages=25), slides_questions(14, 3, 3), counts) == []

def test_slides_profile_rejects_short_decks_and_wrong_mix():
    problems = validate(slides_manifest(pages=12), slides_questions(13, 3, 3), counts)
    assert any("< 20" in p for p in problems) and any("question mix" in p for p in problems)

def test_default_profile_rules_unchanged():  # existing t1–t3 fixture still validates, and 2 long docs still fail
def test_document_needs_exactly_one_of_url_path_or_parts(): ...
```

`test_build_corpus.py`: `test_path_source_is_copied_after_sha256_check` and `test_path_source_with_wrong_sha256_fails`.
`test_run_eval.py`: `test_tenant_flag_limits_ingest_and_questions` — with `--tenant eval-t4`, only `eval-t4` documents are ingested and only its questions scored.

- [ ] **Step 2: Run** `cd evals; pytest tests/test_dataset.py tests/test_build_corpus.py tests/test_run_eval.py -v` → the new tests FAIL.
- [ ] **Step 3: Implement** in `dataset.py`: `SLIDES_KIND_COUNTS = {"answerable": 14, "confusable": 3, "no_answer": 3}`, `SLIDES_MIN_PAGES = 20`; a tenant with `"profile": "slides"` needs ≥ 2 single decks of ≥ 20 pages, no stitched doc, and that mix; a single document has exactly one of `url` / `path`. In `build_corpus.py`, a `path` source is read from the repo root instead of fetched, then goes through the same `verify_sha256` and copy. Add `--tenant` (append) to `run_eval.py`, filtering both documents and questions.
- [ ] **Step 4: Run** the same command → PASS.
- [ ] **Step 5: Add the 3 decks** to `manifest.json` as tenant `eval-t4`, `"profile": "slides"`, documents `t4-d1…t4-d3` with `path`, `filename` (original name), `license: "licensed to the project owner for this use; local only, not redistributed"`, `language` per deck; hashes from `python tools/build_corpus.py --print-hashes`; then `python tools/build_corpus.py`.
- [ ] **Step 6: Write 20 questions** (`t4-a01…a14`, `t4-c01…c03`, `t4-n01…n03`) in the existing JSONL shape, in each deck's language, ground-truth pages read off the PDF. Confusable = a topic that appears in more than one unit with the answer in one. Run `pytest tests/ -v` and the dataset's own validation entry point → no problems.
- [ ] **Step 7: GATE — user reviews the 20 questions.** Apply corrections.
- [ ] **Step 8: Baseline on chunker 1:** `python run_eval.py --label phase2-t4-baseline --tenant eval-t4` → report written, `Cross-tenant leaks: 0`.
- [ ] **Step 9: Commit** `evals: add eval-t4 slide tenant and chunker-1 baseline`.

---

### Task 1: Page reader and token counter

**Files:**
- Create: `ai/src/docite_ai/chunking/__init__.py` (empty for now), `ai/src/docite_ai/chunking/text.py`
- Modify: `ai/pyproject.toml` (declare `pymupdf4llm>=X.Y` where `X.Y` is the installed version from `pip show pymupdf4llm`; used by Task 3)
- Test: `ai/tests/chunking/test_text.py`, fixtures built in-test with `fitz` (no binary fixtures committed)

**Interfaces:**
- Produces:
  - `@dataclass(frozen=True) class Page: number: int; text: str; landscape: bool`
  - `@dataclass(frozen=True) class Piece: text: str; page_number: int; page_end: int; section_path: str`
  - `count_tokens(text: str) -> int`
  - `truncate_to_tokens(text: str, max_tokens: int) -> str`
  - `read_pages(file_bytes: bytes) -> list[Page]` — every physical page (blank ones with `text == ""`), NFC text from `get_text("text")`, `landscape = rect.width > rect.height`.

- [ ] **Step 1: Write the failing tests**

```python
def test_count_tokens_is_not_truncated_at_512():
    assert count_tokens("Điều 5. " * 400) > 512

def test_count_tokens_excludes_special_tokens():
    assert count_tokens("") == 0

def test_truncate_to_tokens_respects_limit():
    assert count_tokens(truncate_to_tokens("Chương II " * 100, 48)) <= 48

def test_read_pages_keeps_physical_numbers_for_blank_pages():
    pages = read_pages(pdf(["một", "", "ba"]))
    assert [(p.number, p.text) for p in pages] == [(1, "một"), (2, ""), (3, "ba")]

def test_read_pages_normalizes_nfc_and_reads_orientation():
    pages = read_pages(pdf(["Tiếng"], landscape=True))
    assert pages[0].text == "Tiếng" and pages[0].landscape
```

- [ ] **Step 2: Run** `cd ai; pytest tests/chunking/test_text.py -v` → FAIL (module missing).
- [ ] **Step 3: Implement** `text.py`. Tokenizer: build once, lazily — `register_e5_small()`, `TextEmbedding(AI_CONFIG.embedding_model).model.tokenizer`, `copy.deepcopy`, `no_truncation()`, `no_padding()`; count = `len(encode(text, add_special_tokens=False).ids)`. Reuse the pipeline's `_embedder` instead of loading the model twice if importing it causes no cycle; otherwise load the tokenizer alone.
- [ ] **Step 4: Run** → PASS. `ruff check src/ tests/`.
- [ ] **Step 5: Commit** `ai: add page reader and untruncated token counter`.

---

### Task 2: Document-type detector

**Files:**
- Create: `ai/src/docite_ai/chunking/detect.py`
- Modify: `ai/src/docite_ai/types.py` (add `DocType = Literal["legal", "slides", "general"]`)
- Test: `ai/tests/chunking/test_detect.py`

**Interfaces:**
- Consumes: `Page` (Task 1).
- Produces: `detect_doc_type(pages: list[Page]) -> DocType`; module constants `ARTICLE_LINE` (the Global Constraints regex), `LEGAL_MIN_LINES = 3`, `LEGAL_MIN_PAGE_SHARE = 0.20`, `SLIDES_MIN_LANDSCAPE_SHARE = 0.80`, `SLIDES_MAX_MEDIAN_WORDS = 120`. Page share and median are over all pages (blank pages count as 0 words).

- [ ] **Step 1: Write the failing tests**

```python
def test_articles_on_enough_pages_is_legal(): ...      # 10 pages, "Điều N." on 3 of them → "legal"
def test_quoted_articles_count_for_detection(): ...    # '“Điều 14. ...' lines → "legal"
def test_three_article_lines_on_one_page_of_twenty_is_general(): ...  # share 0.05 → "general"
def test_landscape_sparse_pages_are_slides(): ...      # 10 landscape pages × 40 words → "slides"
def test_landscape_dense_pages_are_general(): ...      # 10 landscape pages × 400 words → "general"
def test_empty_document_is_general(): ...

@pytest.mark.skipif(not CORPUS.exists(), reason="eval corpus not downloaded")
def test_eval_corpus_is_classified_as_measured():
    expected = {"t1-d1": "legal", "t2-d1": "legal"} | {d: "slides" for d in T4_DOCS}
    for doc_id, path in corpus_pdfs():  # evals/.work/pdfs (via evals/dataset.pdf_path)
        assert detect_doc_type(read_pages(path.read_bytes())) == expected.get(doc_id, "general"), doc_id
```

- [ ] **Step 2: Run** `pytest tests/chunking/test_detect.py -v` → FAIL.
- [ ] **Step 3: Implement** `detect_doc_type`.
- [ ] **Step 4: Run** → PASS, including the corpus test (corpus downloaded in Task 0). If a `t4` deck is not `slides`, record its landscape share and median words and stop: the threshold is a spec decision.
- [ ] **Step 5: Commit** `ai: detect legal, slides and general documents`.

---

### Task 3: Generic splitter and `general` chunker

**Files:**
- Create: `ai/src/docite_ai/chunking/general.py`
- Test: `ai/tests/chunking/test_general.py`

**Interfaces:**
- Consumes: `Piece`, `count_tokens` (Task 1).
- Produces:
  - `split_text(text: str, max_tokens: int) -> list[str]` — recursive: newline, then sentence end (`(?<=[.!?…])\s+`), then space; adjacent parts re-packed up to `max_tokens`; a single word over budget is cut by `truncate_to_tokens` repeatedly (never dropped).
  - `markdown_pages(file_bytes: bytes) -> list[tuple[int, str]]` — `pymupdf4llm.to_markdown(doc, page_chunks=True, use_ocr=False)`, `(physical page number, NFC text)`.
  - `chunk_general(md_pages: list[tuple[int, str]], max_tokens: int) -> list[Piece]` — `#` lines are headings (level = number of `#`) and always start a new chunk; blocks (blank-line separated) are packed up to `max_tokens`; a heading with no body before the next heading joins the next chunk; section path = enclosing heading texts outer → inner joined by ` › `; stored text strips leading `#` and `**`/`__`.

- [ ] **Step 1: Write the failing tests**

```python
def test_split_text_never_exceeds_budget_and_loses_no_words(): ...
    # 2,000-token paragraph with no newline → every part ≤ 100; " ".join(parts).split() == text.split()
def test_split_text_cuts_an_unbreakable_token_run(): ...   # 600-char string without spaces, budget 50
def test_heading_starts_new_chunk_and_sets_path(): ...
    # "# A\n\npara\n\n## B\n\npara2" → paths ["A", "A › B"]
def test_heading_without_body_joins_next_chunk(): ...      # "# A\n\n## B\n\ntext" → one chunk, path "A › B", text starts "A"
def test_chunk_spanning_pages_records_first_and_last_page(): ...
def test_markdown_markers_are_stripped_from_stored_text(): ...
def test_general_chunks_respect_budget_on_448_and_256(): ...  # parametrize
```

- [ ] **Step 2: Run** `pytest tests/chunking/test_general.py -v` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS. Live check: run `chunk_general(markdown_pages(t1-d2 bytes), 448)` in a scratch script; record piece count and max tokens (≤ 448) in the task report.
- [ ] **Step 5: Commit** `ai: add recursive splitter and general chunker`.

---

### Task 4: `legal` and `slides` chunkers

**Files:**
- Create: `ai/src/docite_ai/chunking/legal.py`, `ai/src/docite_ai/chunking/slides.py`
- Test: `ai/tests/chunking/test_legal.py`, `ai/tests/chunking/test_slides.py`

**Interfaces:**
- Consumes: `Page`, `Piece`, `count_tokens` (T1); `split_text` (T3).
- Produces:
  - `chunk_legal(pages: list[Page], max_tokens: int) -> list[Piece]`
  - `chunk_slides(pages: list[Page], max_tokens: int) -> list[Piece]`

Legal rules (spec T4/T5): boundary lines are **unquoted** `^Điều\s+\d+[a-zđ]?\s*\.` and amendment items `^\d+\.\s+(Sửa đổi|Bổ sung|Bãi bỏ|Thay thế)`; `^(Chương|CHƯƠNG)\s+[IVXLC\d]+` and `^(Mục|MỤC)\s+\d+` lines update the path only (the next non-empty line is the chapter title, appended); text before the first boundary is one segment with path = chapter path or empty. Path = `Chương … › Mục … › {boundary line, cut to 120 chars}`. A segment over budget splits at `^\d+\.\s` lines (Khoản), packed up to budget, then `split_text`; all parts keep the segment's path.

Slides rules: one piece per non-blank page; a page under 40 tokens merges into the next non-blank page (the last one merges into the previous); path = first non-empty line of the piece's first page (≤ 120 chars); over budget → `split_text`.

- [ ] **Step 1: Write the failing tests**

```python
def test_each_article_is_one_chunk_with_chapter_path(): ...
    # "Chương I\nQUY ĐỊNH CHUNG\nĐiều 1. Phạm vi\n...\nĐiều 2. Đối tượng\n..." →
    # paths ["Chương I QUY ĐỊNH CHUNG › Điều 1. Phạm vi", "Chương I QUY ĐỊNH CHUNG › Điều 2. Đối tượng"]
def test_long_article_splits_at_clauses_and_keeps_path(): ...   # 3 Khoản × 250 tokens, budget 448 → 2+ pieces, same path, each ≤ 448
def test_amendment_item_keeps_quoted_article_inside(): ...
    # 'Điều 1. Sửa đổi...\n1. Sửa đổi, bổ sung Điều 14 như sau:\n“Điều 14. Nội dung\n...”\n2. Bãi bỏ Điều 20.'
    # → item 1 is one piece containing '“Điều 14.'; item 2 is its own piece
def test_preamble_before_first_article_is_its_own_piece(): ...
def test_article_spanning_pages_records_page_end(): ...
def test_legal_without_boundaries_still_chunks_within_budget(): ...  # plain prose → ≥1 piece, all ≤ 448

def test_slide_per_page_with_title_path(): ...
def test_short_slide_merges_into_next_page(): ...       # page 2 "Agenda" → piece(page 2..3)
def test_last_short_slide_merges_into_previous(): ...
def test_slides_skip_blank_pages_without_renumbering(): ...  # pages 1, (blank 2), 3 → page numbers 1 and 3
def test_slides_on_portrait_text_page_splits_within_budget(): ...  # 1,500-token page → all ≤ 448

@pytest.mark.skipif(not CORPUS.exists(), reason="eval corpus not downloaded")
def test_corpus_legal_documents_chunk_by_article(): ...
    # t1-d1 (Luật Doanh nghiệp 2020, 218 Điều) → ≥ 218 pieces, all ≤ 448 tokens;
    # t2-d1 → no piece path starts with a quoted '“Điều'
```

- [ ] **Step 2: Run** `pytest tests/chunking/test_legal.py tests/chunking/test_slides.py -v` → FAIL.
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `ai: add legal and slide chunkers`.

---

### Task 5: Pipeline wiring, header, Chroma metadata

**Files:**
- Modify: `ai/src/docite_ai/chunking/__init__.py`, `ai/src/docite_ai/types.py`, `ai/src/docite_ai/config.py`, `ai/src/docite_ai/pipeline.py`, `ai/src/docite_ai/vectorstore/chromadb.py`
- Test: `ai/tests/chunking/test_chunk_document.py`; update `ai/tests/test_pipeline_document_scope.py`, `ai/tests/test_pipeline_nonblocking.py`, `ai/tests/test_vectorstore.py`

**Interfaces:**
- Consumes: T1–T4.
- Produces:
  - `chunk_document(file_bytes: bytes, filename: str, doc_type: DocType | None) -> tuple[list[Piece], int, DocType, str]` → (pieces, page_count, applied type, title). `doc_type=None` → `detect_doc_type`. Title = `Path(filename).stem` with `_`/`-` → spaces (PDF metadata titles are ignored: the t4 decks all say "Presentation").
  - `build_header(title: str, section_path: str) -> str` → `f"{title} › {section_path}"` (or `title` when the path is empty), cut to `AI_CONFIG.header_max_tokens`.
  - `PageChunk` gains `page_end: int = 0` and `section_path: str = ""` (last, defaulted, so existing positional constructions keep working); `page_end` below `page_number` is normalized to `page_number` in `__post_init__`.
  - `pipeline._extract_chunks(file_bytes, document_id, filename, doc_type) -> tuple[list[PageChunk], int, DocType, str]`
  - `pipeline.ingest_document(document_id, tenant_id, filename, file_bytes, doc_type: DocType | None = None) -> tuple[list[PageChunk], int, DocType]` — embeds `PASSAGE_PREFIX + build_header(title, c.section_path) + "\n" + c.text`; stores `c.text`.
  - `AIConfig`: remove `chunk_size_tokens`, `chunk_overlap_tokens`; add `legal_max_tokens = 448`, `slides_max_tokens = 448`, `general_max_tokens = 448` (provisional until T9), `header_max_tokens = 48`; `chunker_version = 2`.
  - Chroma metadata adds `page_end`, `section_path`; `search` reads them with defaults `page_number` and `""`.

- [ ] **Step 1: Write the failing tests**

```python
def test_override_wins_over_detection(): ...            # legal-looking PDF + doc_type="general" → applied "general"
def test_auto_detects_when_no_override(): ...
def test_title_is_filename_stem(): ...                  # metadata title "Presentation", "Quy_che-2024.pdf" → "Quy che 2024"
def test_embedded_input_fits_512_with_worst_case_header():
    # 300-token title, 300-token path, a 448-token chunk → count of the embedded string
    # (with special tokens, i.e. FastEmbed's own encode length before truncation) ≤ 512
def test_ingest_embeds_header_but_stores_plain_text(monkeypatch): ...
    # capture embedder input: starts "passage: Title › Path\n"; returned chunk.text has no header
def test_ingest_returns_applied_type(monkeypatch): ...
def test_upsert_writes_page_end_and_section_path(): ...                 # test_vectorstore.py
def test_search_defaults_metadata_of_chunker_1_vectors(): ...           # upsert raw metadata without the new keys → page_end == page_number, section_path == ""
```

Update existing tests: `_extract_chunks` monkeypatches return 4-tuples; `ingest_document` results unpack 3 values.

- [ ] **Step 2: Run** `pytest tests/ -v` → new tests FAIL.
- [ ] **Step 3: Implement.** Grep for `chunk_size_tokens|chunk_overlap_tokens` across `ai/`, `apps/api/`, `evals/` and remove every use.
- [ ] **Step 4: Run** `pytest tests/ -v` and `ruff check src/ tests/` → all PASS. Perf check: time `chunk_document` + embed on t1-d2 (≥ 100 pages) in a scratch script; record seconds per 100 pages (Phase 1: 66.2 s embed).
- [ ] **Step 5: Commit** `ai: chunk by document type and embed with section header`.

---

### Task 6: Schema, worker and documents API

**Files:**
- Create: `apps/api/app/db/migrations/versions/20261130_0010_document_type.py` (`down_revision = "20261121_0009"`)
- Modify: `apps/api/app/models/document.py`, `apps/api/app/models/chunk.py`, `apps/api/app/workers/ingest_document.py`, `apps/api/app/api/v1/documents.py`, `docs/api-contract.md` (Documents section)
- Test: `apps/api/tests/unit/test_schema.py`, `apps/api/tests/integration/test_ingestion_lifecycle.py`, `apps/api/tests/integration/test_reingest.py`, new `apps/api/tests/integration/test_document_type.py`

**Interfaces:**
- Consumes: `pipeline.ingest_document(..., doc_type) -> (chunks, page_count, applied)` (T5).
- Produces:
  - Columns: `documents.doc_type VARCHAR(16) NULL`, `documents.chunk_method VARCHAR(16) NULL`, each with a CHECK `IN ('legal','slides','general')` named like the existing status check; `chunks.section_path TEXT NULL`.
  - `worker.ingest_document(document_id, tenant_id, filename, file_bytes, doc_type: str | None = None)` → writes `chunk_method = applied`, `Chunk.section_path`.
  - `worker.reingest_document(document_id, tenant_id)` reads `document.doc_type` from the row it already loads and passes it on; writes `chunk_method`, `section_path`.
  - `POST /v1/documents`: `doc_type: Annotated[str | None, Form()] = None`; validated before any file/quota work; stored on the row; passed to the background task.
  - `PATCH /v1/documents/{document_id}`: body `{"doc_type": "legal" | "slides" | "general" | null}`; admin; tenant-scoped lookup (`404` for another tenant's id); `409` unless `ready`; same value → `200` with no task; else set `doc_type`, set `chunker_version = None`, commit, `background_tasks.add_task(reingest_document, id, tenant_id)`; returns `_payload`.
  - `_payload` adds `doc_type`, `chunk_method`.

- [ ] **Step 1: Write the failing tests**

```python
# test_document_type.py
async def test_upload_rejects_unknown_doc_type(): ...           # 422 "Loại tài liệu không hợp lệ.", no quota used, no file written
async def test_upload_passes_override_to_worker(): ...          # doc_type="legal" → row.doc_type == "legal", task args include "legal"
async def test_patch_requires_admin(): ...                      # member → 403
async def test_patch_other_tenant_document_is_404(): ...
async def test_patch_processing_document_is_409(): ...          # detail "Chỉ đổi được loại của tài liệu đã sẵn sàng."
async def test_patch_same_value_schedules_nothing(): ...
async def test_patch_marks_document_outdated_so_failed_reingest_is_retried(): ...
    # PATCH legal → row.doc_type "legal", chunker_version None; make the re-ingest fail →
    # reingest_outdated(tenant_id=t) selects the document again
async def test_payload_exposes_doc_type_and_chunk_method(): ...

# test_reingest.py
async def test_reingest_uses_row_override_and_records_method_and_paths(): ...
# test_ingestion_lifecycle.py: mocks return (chunks, page_count, "general"); assert chunk_method == "general"
# test_schema.py: the two CHECK constraints reject "topic"; section_path nullable
```

- [ ] **Step 2: Run** `cd apps/api; pytest tests/unit/test_schema.py tests/integration/test_document_type.py tests/integration/test_reingest.py tests/integration/test_ingestion_lifecycle.py -v -m "integration or not integration"` → new tests FAIL.
- [ ] **Step 3: Implement** migration, models, worker, router; update `docs/api-contract.md` (upload field, PATCH endpoint with 403/404/409/422, payload fields, the unsearchable window during a type change).
- [ ] **Step 4: Run** `alembic upgrade head` on the test database configured for integration tests, `alembic check` (no diff), `pytest tests/ -v`, `ruff check .`, `ruff format --check .` → all PASS. Run the existing `test_tenant_isolation.py` and `test_security_boundaries.py` explicitly; both must stay green.
- [ ] **Step 5: Commit** `api: store document type, add type override and re-ingest on change`.

---

### Task 7: Web — type select at upload and per row (review-gated)

**Files:**
- Modify: `apps/web/src/lib/types.ts`, `apps/web/src/lib/backendApi.ts`, `apps/web/src/pages/DocumentsPage.tsx`

**Interfaces:**
- Consumes: `POST /v1/documents` field `doc_type`; `PATCH /v1/documents/{id}`; payload `doc_type`, `chunk_method` (T6).
- Produces:
  - `type DocType = "legal" | "slides" | "general"`; `DocItem` gains `docType: DocType | null`, `chunkMethod: DocType | null`.
  - `backendUploadDocument(file: File, docType: DocType | null): Promise<DocItem>` (appends `doc_type` only when not null).
  - `backendSetDocumentType(id: string, docType: DocType | null): Promise<DocItem>`.
  - Labels map: `legal → "Văn bản pháp quy / quy chế / hợp đồng"`, `slides → "Slide trình chiếu"`, `general → "Khác"`, `null → "Tự động nhận diện"`.

UI: admin sees a labeled `<select>` "Loại tài liệu" next to the drop zone (default `Tự động nhận diện`), used by the next upload. Table gets a "Loại tài liệu" column for everyone: admins get a `<select>` on `ready` rows (change → PATCH, row shows its status from the response, error shown like delete errors); other rows and members see text — `Tự động · {label(chunkMethod)}` when `docType` is null and `chunkMethod` is set, `label(docType)` otherwise. The mobile list shows the same text under the filename. Follow the page's existing select/button styles and light-mode tokens.

- [ ] **Step 1: Implement** the three files.
- [ ] **Step 2: Run** `cd apps/web; npm run lint; npx tsc --noEmit -p tsconfig.app.json; npm run build` → all succeed.
- [ ] **Step 3: Live check** with API + web running: as admin upload a legal PDF with `Tự động nhận diện` → row shows `Tự động · Văn bản pháp quy / quy chế / hợp đồng` once ready; change it to `Khác` → PATCH 200, row updates, after re-ingest `chunk_method` = `general`; as member the column is text only. Screenshot desktop and 375 px width.
- [ ] **Step 4: GATE — user reviews the screenshots.**
- [ ] **Step 5: Commit** `web: choose document type at upload and per document`.

---

### Task 8: Eval runner for the new chunker

**Files:**
- Modify: `evals/run_eval.py`, `evals/tools/threshold_sweep.py`
- Test: `evals/tests/test_run_eval.py`

**Interfaces:**
- Consumes: `pipeline.ingest_document(..., doc_type) -> (chunks, pages, applied)`, `PageChunk.page_end` (T5).
- Produces: hits `Hit(c.chunk.document_id, c.chunk.page_number, c.chunk.page_end)` in both files; ingest uses the manifest `filename` (titles match production); `--general-max-tokens N` sets `AI_CONFIG.general_max_tokens` before ingest and is written to the report config; per-document `chunk_method` and chunk count in `ingest_records`.

- [ ] **Step 1: Write the failing tests** — `test_hits_use_page_end`, `test_ingest_uses_manifest_filename`, `test_general_max_tokens_flag_reaches_config_and_report`, `test_ingest_records_chunk_method`.
- [ ] **Step 2: Run** `cd evals; pytest tests/ -v` → FAIL.
- [ ] **Step 3: Implement.** Check how `--reuse-index` interacts with a changed `--general-max-tokens`: a reused index from another size would mix chunkings, so refuse the combination unless the stored report config matches (or document that `--reuse-index` must not be used across sizes, enforced by an error).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `evals: measure page ranges and general chunk size`.

---

### Task 9: Choose the general chunk size

**Files:**
- Create: `evals/reports/phase2-g256.{json,md}`, `evals/reports/phase2-g448.{json,md}`
- Modify: `ai/src/docite_ai/config.py` (`general_max_tokens`)

- [ ] **Step 1: Run** with a fresh Chroma dir for each (no `--reuse-index`): `python run_eval.py --label phase2-g256 --general-max-tokens 256` and `--label phase2-g448 --general-max-tokens 448`. All four tenants.
- [ ] **Step 2: Compare** with `python compare.py` against `phase1-e5` (t1–t3) and `phase2-t4-baseline` (t4). Rule (spec T6): higher Recall@5 on t1–t3 wins; tie (|Δ| < 0.005) → 448. Leaks must be 0 in both. Explain the number per **Explain the Number**: which questions changed rank, and whether `legal` docs (unaffected by this flag) stayed identical between the runs.
- [ ] **Step 3: Set** `general_max_tokens` to the winner; `pytest ai/tests -v` green.
- [ ] **Step 4: Gate check:** Recall@5 on t1–t3 not below `phase1-e5` (0.885) by more than run-to-run noise; t4 not below its baseline. A miss stops the plan for a decision (do not tune thresholds to pass).
- [ ] **Step 5: Commit** `config: choose general chunk size from eval`.

---

### Task 10: Re-ingest, report and final verification

**Files:**
- Create: `docs/reports/phase-2-doc-type-chunking.md`
- Modify: `docs/DECISIONS.md` (Chunking row: final size, measured numbers), `docs/superpowers/plans/2026-11-21-roadmap-phases-0-3.md` (Phase 2 section → this plan)

- [ ] **Step 1: CPU gate:** ingest a ≥ 300-page `general` PDF (t1-d2 or the largest corpus doc) through `pipeline.ingest_document`; ≤ 10 minutes on the dev laptop. Record seconds.
- [ ] **Step 2: Re-ingest the dev library** with the API stopped: `python scripts/reingest_all.py --dry-run`, then without `--dry-run`. Expected: `selected == succeeded`. (Not destructive to rows; vectors are rewritten.)
- [ ] **Step 3: Write the report** (objectives, implementation, evidence, measured results table: Recall@5, MRR, wrong-document rate, no-source accuracy, leaks, p50/p95, ingest s/100 pages for phase1-e5 vs phase2 per tenant; risks: long tables, short contracts unmeasured, first-page citation for spanning chunks, unsearchable window during a type change; next decisions: Phase 3 BM25 + rerank).
- [ ] **Step 4: Full verification:**
  - `cd ai; pytest tests/ -v; ruff check src/`
  - `cd apps/api; pytest tests/ -v; ruff check .; ruff format --check .; alembic check`
  - `cd apps/web; npm run lint; npx tsc --noEmit -p tsconfig.app.json; npm run build`
  - `cd evals; pytest tests/ -v`
  All green; report actual output in the task report.
- [ ] **Step 5: Commit** `docs: phase 2 report and decisions`.
