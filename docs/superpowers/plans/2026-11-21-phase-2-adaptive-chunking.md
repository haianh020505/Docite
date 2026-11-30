# Phase 2 — Adaptive chunking Implementation Plan

> **Superseded on 2026-11-30** by `2026-11-30-phase-2-doc-type-chunking.md`. Not executed; kept for history.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 105-word page windows with Adaptive Chunking (three candidate chunkings per document, scored with four intrinsic metrics, the best one kept), give every chunk a document/section header for embedding, store the chosen method and section path, and prove in the eval that adaptive selection is not worse than the best single candidate.

**Architecture:** `ai/` vendors four upstream files unchanged and adds two Docite modules: `chunking/parse.py` (PDF → Markdown pages, block split points, headings) and `chunking/adaptive.py` (candidates, metrics, selector, header). `pipeline.ingest_document` calls them, embeds `passage: {header}\n{chunk_text}` and stores plain `chunk_text`. The API stores `documents.chunk_method` and `chunks.section_path`; `chunker_version` goes to 2, so `reingest_all.py` (Phase 1) re-chunks every ready document. The eval gains `--chunk-method` to force one candidate.

**Tech Stack:** pymupdf4llm 2.0 (`to_markdown(page_chunks=True, use_ocr=False)`), vendored adaptive-chunking @ `ea87ce8e1a97888f3f179e7f1359ff7f43fb179d` (MIT), numpy, pandas, tiktoken (import-time only), `tokenizers` (e5 tokenizer), FastEmbed e5-small, ChromaDB, SQLAlchemy 2 async + Alembic, pytest.

**Spec:** `docs/superpowers/specs/2026-11-12-adaptive-chunking-design.md` (§1–§5, §8, Phases). Roadmap: `docs/superpowers/plans/2026-11-21-roadmap-phases-0-3.md` (decisions B, E). Phase 1 report: `docs/reports/phase-1-embedder.md`.

## Global Constraints

- Candidates exactly `recursive_256`, `recursive_448`, `page`; size bounds min 64 / max 448 e5 tokens; DCC window 480 tokens; four metrics SC, BI, ICC, DCC with equal weights 0.25; argmax; ties → `recursive_256` (spec §3). RC, LLM-regex and semantic candidates are out of scope.
- Every token count is e5-small's tokenizer **without truncation and without special tokens**; never `tiktoken` (spec §"What must change").
- List-marker separator uses Unicode letters: `r"(?<=\n)\s*\(?[^\W_]{1,4}[.)]\s+"` (spec).
- Embedded text: `passage: {header}\n{chunk_text}`, header = `{document title} › {section path}` cut to 48 e5 tokens; stored chunk text = `chunk_text` only (spec §4).
- Document title = PDF metadata `title` if non-blank, else the filename without extension.
- All text is NFC-normalized before parsing output is used. No OCR (`use_ocr=False`); a PDF without text yields no chunks (today's behavior).
- Vendored files are byte-identical to upstream at the pinned commit, with upstream `LICENSE` and `VENDORED.md`; no torch/spaCy/scikit-learn/langdetect import on the code paths Docite calls.
- Migration additive and nullable: `documents.chunk_method VARCHAR(32) NULL`, `chunks.section_path TEXT NULL`; revision `20261121_0010`, down revision `20261121_0009`.
- CPU gate: full adaptive ingest of a 300-page PDF ≤ 10 minutes on this laptop (spec §6, decision E).
- Every Chroma operation keeps `where` with `tenant_id`. Eval runs: leaks 0, otherwise the phase stops.
- No commits unless the user asks. `.env` is never printed. Eval runs are retrieval-only (no Groq).

## Review Focus

- The FastEmbed tokenizer truncates at 512: counting with it would make oversized chunks look compliant. Counts must use an untruncated copy (test: a 900-token text counts > 512).
- No embedded input may exceed 512 tokens: gap repair can append text to a chunk after splitting, and the header adds up to 48 tokens (test: every embedded string of the fixture ≤ 512 tokens; oversize after repair is re-split).
- Blank or image-only pages in the middle of a PDF: page numbers stay physical, so a chunk after a blank page cites the right page (test).
- pymupdf4llm 2.0 runs OCR by default (warning "RapidOCR is missing"): OCR must stay off, so a scanned PDF still gives "no text" and costs nothing.
- Documents where every metric is undefined (one chunk, one page) or every candidate fails the gap check: the selector must still return a method (`recursive_256`), never raise or pick NaN.

---

### Task 1: Vendor the upstream core and declare dependencies

**Files:**
- Create: `ai/src/docite_ai/chunking/_vendor/__init__.py` (empty), `ai/src/docite_ai/chunking/_vendor/adaptive_chunking/{__init__.py (empty, NOT upstream's: it imports parsing/pandas pipeline), splitters.py, metrics.py, postprocessing.py, chunking_utils.py, LICENSE, VENDORED.md}`
- Modify: `ai/pyproject.toml` (deps `pymupdf4llm>=0.2`, `pandas>=2`, `tiktoken>=0.7`; ruff `extend-exclude = ["src/docite_ai/chunking/_vendor"]`)
- Test: `ai/tests/test_chunking_vendor.py`

- [ ] **Step 1: Write the failing test** `test_vendored_core_imports_without_heavy_deps`: with `sys.modules` entries for `torch`, `spacy`, `sklearn`, `sentence_transformers`, `langdetect` set to `None` (monkeypatch), importing `docite_ai.chunking._vendor.adaptive_chunking.{splitters,metrics,postprocessing}` succeeds and `RecursiveSplitter`, `compute_size_compliance`, `compute_block_integrity`, `compute_intrachunk_cohesion`, `compute_contextual_coherence`, `repair_gaps_between_chunks`, `check_chunk_gaps`, `get_page_info`, `get_title_info`, `split_oversized_chunks`, `merge_small_chunks_to_neighbours` exist.
- [ ] **Step 2: Run to verify it fails.** From `ai/`: `.venv/Scripts/python.exe -m pytest tests/test_chunking_vendor.py -q`. Expected: FAIL (`ModuleNotFoundError`).
- [ ] **Step 3: Vendor.** Download the four files and `LICENSE` from `https://raw.githubusercontent.com/ekimetrics/adaptive-chunking/ea87ce8e1a97888f3f179e7f1359ff7f43fb179d/...` into a fresh scratch directory, read them, then copy unchanged; `VENDORED.md` gives source URL, full commit, file list, SHA-256 of each file and "do not edit; update by re-vendoring". `pip install pandas tiktoken` into `ai/.venv` (pymupdf4llm 2.0 is already installed).
- [ ] **Step 4: Run to verify it passes.** Same command, then `.venv/Scripts/python.exe -m pytest tests/ -q` and `.venv/Scripts/ruff.exe check src/ tests/`. Expected: all pass.

### Task 2: Parser adapter

**Files:**
- Create: `ai/src/docite_ai/chunking/parse.py`
- Test: `ai/tests/test_chunking_parse.py` (fixture PDFs built in the test with `fitz`: a 20 pt heading line and 11 pt body text; a blank middle page; NFD Vietnamese text)

**Interfaces:**
- Produces: `@dataclass ParsedDocument(full_text: str, pages: dict[int, str], split_points: list[int], titles: list[dict], title: str)` and `parse_pdf(file_bytes: bytes, filename: str) -> ParsedDocument`.

- [ ] **Step 1: Write the failing tests.**
  - `test_pages_concatenate_to_full_text`: `"".join(doc.pages.values()) == doc.full_text`; keys are `1..page_count` in order, blank pages present as `""`.
  - `test_split_points_mark_block_boundaries`: every split point `p` satisfies `0 < p < len(full_text)` and `full_text[p-2:p] == "\n\n"`; page boundaries are split points.
  - `test_headings_become_titles`: the 20 pt line yields one title dict with `title` (the `#` line stripped), `level ≥ 1`, `start < end`, `full_text[start:].startswith("#")`, `end` = next heading of the same or higher level or `len(full_text)`.
  - `test_text_is_nfc`: an NFD input word appears NFC in `full_text` and `pages`.
  - `test_title_from_metadata_or_filename`: metadata title `"Báo cáo"` → `"Báo cáo"`; blank metadata, filename `"so-tay.pdf"` → `"so-tay"`.
  - `test_pdf_without_text_is_empty`: an image-only/blank PDF → `full_text == ""`, `split_points == []`.
- [ ] **Step 2: Run to verify they fail.** `pytest tests/test_chunking_parse.py -q`. Expected: FAIL (`ModuleNotFoundError`).
- [ ] **Step 3: Implement** with `pymupdf4llm.to_markdown(fitz_doc, page_chunks=True, use_ocr=False, show_progress=False)` (drop any kwarg the installed 2.0 rejects; ledger it). Per page: NFC, strip trailing whitespace, append `"\n\n"` (no `<!-- PageBreak -->` marker, so stored text has no HTML comments). Split points: offsets right after each `\n{2,}` run, excluding `len(full_text)`. Titles as upstream `PyMuPDFParser.convert_raw_results_to_markdown` (`^(#{1,6})\s+(.+)`, end = next heading with level ≤ own).
- [ ] **Step 4: Run to verify they pass**, plus ruff. Expected: all pass.

### Task 3: Candidates, metrics and selector

**Files:**
- Create: `ai/src/docite_ai/chunking/adaptive.py`
- Modify: `ai/src/docite_ai/config.py`
- Test: `ai/tests/test_chunking_adaptive.py`

**Interfaces:**
- Consumes: `ParsedDocument` (Task 2), vendored functions (Task 1).
- Produces: `CANDIDATES = ("recursive_256", "recursive_448", "page")`; `SEPARATORS: list[str]`; `e5_token_counter() -> Callable[[str], int]` (lru-cached, untruncated, no special tokens); `class MemoEncoder(embed: Callable[[list[str]], list[np.ndarray]])` with `encode(texts, batch_size=16, show_progress_bar=False, convert_to_numpy=True, normalize_embeddings=True) -> np.ndarray` (prefixes `passage: `, memoizes per text); `build_candidates(doc: ParsedDocument, count) -> dict[str, list[str]]` (only candidates passing `check_chunk_gaps`); `score_candidates(candidates, doc, count, encoder) -> dict[str, dict[str, float | None]]`; `select_method(scores) -> str`; `@dataclass ChunkSpec(text: str, page_number: int, page_end: int, section_path: str)`; `chunk_document(doc, encoder, count, method: str = "adaptive") -> tuple[str, list[ChunkSpec]]`. Config: `chunk_min_tokens=64`, `chunk_max_tokens=448`, `header_max_tokens=48`, `dcc_window_tokens=480`, `chunk_method: str = "adaptive"` (or a candidate name, for the eval and a fallback), `chunker_version = 2`; remove `chunk_size_tokens` / `chunk_overlap_tokens`.

- [ ] **Step 1: Write the failing tests.**
  - `test_counter_is_untruncated`: a ~900-token Vietnamese string counts > 512; `count("a") == 1` (no `<s>`/`</s>`).
  - `test_candidates_lose_no_text`: on a synthetic `ParsedDocument` (3 pages, headings, lists), each candidate's chunks pass `check_chunk_gaps(chunks, full_text)` and every chunk ≤ 448 tokens.
  - `test_vietnamese_list_marker_is_a_separator`: `"\nđ) "` matches the list-marker separator; `"\na) "` too.
  - `test_select_method_argmax_ignores_none`: `{"recursive_256": {SC:.9,BI:.5,ICC:None,DCC:.5}, "page": {SC:1,BI:1,ICC:.9,DCC:.9}}` → `"page"`.
  - `test_select_method_tie_and_all_none_go_to_recursive_256`: equal means → `"recursive_256"`; all metrics `None` → `"recursive_256"`.
  - `test_memo_encoder_embeds_each_text_once`: a recording embed fn sees `"passage: x"` once across two `encode(["x","y"])`, `encode(["x"])` calls; output rows are unit-norm.
  - `test_chunk_document_forced_method_skips_scoring`: `method="recursive_448"` → returns `"recursive_448"` and the recording encoder is never called.
  - `test_chunk_specs_carry_pages_and_sections`: a chunk lying on page 3 after a blank page 2 has `page_number == page_end == 3`; a chunk under `## B` inside `# A` (heading not in the chunk) has `section_path == "A › B"`.
- [ ] **Step 2: Run to verify they fail.** Expected: FAIL (`ModuleNotFoundError`).
- [ ] **Step 3: Implement.** Splitters exactly as spec §3 (`RecursiveSplitter(chunk_size=N, chunk_overlap=0, separators=SEPARATORS, is_separator_regex=True, attach_separator_to="start", merging="to_chunk_size", merging_order="forward", length_function=count)`); `page` = page texts → `split_oversized_chunks(splitter=recursive_448, max 448)` → `merge_small_chunks_to_neighbours(min 64, max 448)`; then `repair_gaps_between_chunks`, then re-split any chunk > 448 (repair can grow one), then `check_chunk_gaps`. Metrics: SC(min 64, max 448), BI(`doc.split_points`), ICC(`doc.split_points`, as upstream `compute_metrics.py` does), DCC(`window_context_tokens=480`), all with `count` and the shared `MemoEncoder`; candidate scores logged at INFO. `section_path` = `get_title_info` lines with leading `#` stripped, joined by `" › "`; pages from `get_page_info` (first/last). Empty `full_text` → `(method, [])`.
- [ ] **Step 4: Run to verify they pass**, plus the whole `ai` suite and ruff. Expected: all pass.

### Task 4: CPU gate (spike)

**Files:**
- Create: `evals/.work/spike_adaptive.py` (git-ignored scratch)

- [ ] **Step 1: Measure** on `t3-d1` pages 1–300 (saved as a temporary PDF): parse time, candidate build time, metric time per candidate, final embedding time, total; chosen method; number of texts the encoder embedded vs. cache hits; peak RSS.
- [ ] **Step 2: Gate.** Expected: total ≤ 10 min. Miss → compute ICC/DCC on a fixed, evenly spaced sample of pages (`shortcut: metrics on a page sample, <why>; remove when ingest is fast enough`), with a test that the sample is deterministic, and re-measure. Still a miss → **stop and ask the user**. Ledger the numbers (they go in the report).

### Task 5: Pipeline wiring, header and vector metadata

**Files:**
- Modify: `ai/src/docite_ai/types.py`, `ai/src/docite_ai/pipeline.py`, `ai/src/docite_ai/vectorstore/chromadb.py`
- Test: `ai/tests/test_pipeline_document_scope.py`, `ai/tests/test_pipeline_nonblocking.py`, `ai/tests/test_vectorstore.py`

**Interfaces:**
- Consumes: `parse_pdf`, `chunk_document`, `MemoEncoder`, `e5_token_counter` (Tasks 2–3).
- Produces: `PageChunk.page_end: int | None = None`, `PageChunk.section_path: str = ""`; `pipeline.build_header(title: str, section_path: str, count) -> str` (≤ `header_max_tokens`, cut on token offsets); `ingest_document(...) -> tuple[list[PageChunk], int, str | None]` (chunks, page count, chosen method; `None` when no text); Chroma metadata adds `page_end`, `section_path`, `doc_title`; `search` returns them on `PageChunk`.

- [ ] **Step 1: Write the failing tests.**
  - `test_ingest_embeds_header_and_stores_plain_text` (replaces Phase 1's prefix test): with `parse_pdf`/`chunk_document` monkeypatched to two `ChunkSpec`s, embedded strings are `"passage: T › A\nx"`, `"passage: T\ny"`; stored `PageChunk.text` is `"x"`, `"y"`; the return's third item is the method.
  - `test_header_is_capped_at_48_tokens`: a 200-token title → `count(build_header(...)) <= 48`.
  - `test_embedded_inputs_fit_512_tokens`: ingest a generated 5-page fixture PDF with the real chunker and a recording embedder; every embedded string counts ≤ 512 (with special tokens).
  - `test_vectorstore_round_trips_page_end_and_section` (`test_vectorstore.py`): upsert a chunk with `page_end=4, section_path="A"`; `search` returns them; `where` still requires `tenant_id`.
  - Update `test_pipeline_nonblocking.py` for the 3-tuple.
- [ ] **Step 2: Run to verify they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.** `_extract_chunks` is replaced by `parse_pdf` + `chunk_document(doc, MemoEncoder(_embed_batch), count, AI_CONFIG.chunk_method)` in the worker thread; the final embedding reuses nothing from the memo (header changes the text). `page_count` from the PDF.
- [ ] **Step 4: Run to verify they pass**, plus the whole `ai` suite and ruff.

### Task 6: API storage — migration, models, worker

**Files:**
- Create: `apps/api/app/db/migrations/versions/20261121_0010_chunk_method_section_path.py`
- Modify: `apps/api/app/models/document.py`, `apps/api/app/models/chunk.py`, `apps/api/app/workers/ingest_document.py`
- Test: `apps/api/tests/integration/test_ingestion_lifecycle.py`, `apps/api/tests/integration/test_reingest.py`

**Interfaces:**
- Consumes: `run_ingestion` 3-tuple, `PageChunk.section_path` (Task 5).
- Produces: `Document.chunk_method: Mapped[str | None]` (`String(32)`), `Chunk.section_path: Mapped[str | None]` (`Text`).

- [ ] **Step 1: Write the failing tests.** Fakes return `(chunks, pages, "recursive_256")` with one chunk carrying `section_path="A › B"`. `test_success_stores_chunk_rows_with_ready_status` also asserts `document.chunk_method == "recursive_256"` and the row's `section_path == "A › B"`; `test_reingest_replaces_chunks_and_sets_version` asserts the same after re-ingest.
- [ ] **Step 2: Run to verify they fail.** `pytest tests/integration/test_ingestion_lifecycle.py tests/integration/test_reingest.py -v -m integration`. Expected: FAIL.
- [ ] **Step 3: Implement** migration (two `add_column`, downgrade drops both), model columns, both worker paths unpack 3 values and store `chunk_method` / `section_path`.
- [ ] **Step 4: Apply and verify.** **Confirmation point (user):** `python -m alembic upgrade head` on the dev DB (additive, nullable). Then `python -m alembic check`, `pytest tests/ -v`, `ruff check .`. Expected: all pass.

### Task 7: Eval — forced methods, adaptive check, threshold

**Files:**
- Modify: `evals/run_eval.py`
- Test: `evals/tests/test_run_eval.py`

**Interfaces:**
- Produces: `run_eval.py --chunk-method {adaptive,recursive_256,recursive_448,page}` (sets `AI_CONFIG.chunk_method`, recorded in config); `Hit(document_id, page_number, page_end or page_number)`; report JSON `ingest.documents[*].chunk_method`.

- [ ] **Step 1: Write the failing tests.** `test_hits_use_chunk_page_end`: a retrieved chunk with `page_number=3, page_end=5` and a ground-truth page 4 gives rank 1. `test_chunk_method_flag_sets_config` (parse args → `AI_CONFIG.chunk_method`).
- [ ] **Step 2: Run to verify they fail; implement; run to verify they pass** (`evals/`: pytest + ruff).
- [ ] **Step 3: Runs.** **Confirmation point (user):** four full ingests of 2,177 pages, run one at a time (memory): `--label phase2-adaptive-raw --threshold 0`, and `--label phase2-<method> --chunk-method <method> --threshold 0` for each candidate. Duration is estimated from Task 4 and stated in the confirmation. Expected each: leaks 0.
- [ ] **Step 4: Adaptive check.** `compare.py` of each forced label vs `phase2-adaptive-raw`. Rule (spec §8): adaptive is kept only if its Recall@5 ≥ the best forced candidate's; otherwise `AI_CONFIG.chunk_method` becomes that candidate (ruling ledgered, user told). D4 recomputed.
- [ ] **Step 5: Threshold.** `tools/threshold_sweep.py --label <kept run>`; chosen by the rule the user applied in Phase 1: the threshold 0.03 below the lowest one with any false refusal. Set `no_source_threshold`; final run `--label phase2-final --reuse-index` on the kept index; `compare.py --base phase1-e5 --new phase2-final`.

### Task 8: Re-ingest, docs, verification

**Files:**
- Create: `docs/reports/phase-2-adaptive-chunking.md`
- Modify: `docs/DECISIONS.md` (Chunking row; new D5 row with vendored commit; dependencies; Refusal threshold), `ai/README.md` (chunking section)

- [ ] **Step 1: Re-ingest dev documents.** **Confirmation point (user):** stop API → `python scripts/reingest_all.py --dry-run` (expected 2) → run → dry run again (expected 0).
- [ ] **Step 2: Report** (Vietnamese): objective, CPU gate numbers, methods chosen per eval document, adaptive vs forced table, comparison with Phase 1, threshold, D4, risks (decorative PDFs lose headings; chunks spanning pages cite the first page; vendored code needs manual updates; Markdown markers such as `**` appear in citation excerpts).
- [ ] **Step 3: Full verification.** `ai/`: pytest + ruff; `apps/api/`: `pytest tests/ -v`, `ruff check .`, `ruff format --check .`, `python -m alembic check`; `evals/`: pytest + ruff. Expected: all pass; report actual counts.
