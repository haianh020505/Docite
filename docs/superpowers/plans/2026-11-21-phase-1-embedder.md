# Phase 1 — e5-small embedder, collection v2, re-ingest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the MiniLM embedder with `intfloat/multilingual-e5-small` (with `query: ` / `passage: ` prefixes) in a new Chroma collection, give documents a `chunker_version` and a re-ingest script, recalibrate the dense no-source threshold, and measure the change against the Phase 0 baseline.

**Architecture:** `ai/` registers e5-small as a FastEmbed custom model and prefixes text only at embedding time (stored text stays unprefixed for citations). The collection name and the index version (`chunker_version`) live in `AIConfig`. The API stores `chunker_version` on each ready document; a manual script re-ingests every ready document whose version is null or older, one at a time, while the API is stopped. The eval gains a threshold override, an offline threshold sweep and a two-report comparison.

**Tech Stack:** FastEmbed 0.9.1 (`TextEmbedding.add_custom_model`), ChromaDB, SQLAlchemy 2 async + Alembic, pytest.

**Spec:** `docs/superpowers/specs/2026-11-12-adaptive-chunking-design.md` (§6, §8, Phases). Roadmap and decisions A–G: `docs/superpowers/plans/2026-11-21-roadmap-phases-0-3.md` (decision C: `chunker_version` arrives in this phase).

## Global Constraints

- Embedder `intfloat/multilingual-e5-small`, 384 dimensions, 512 tokens, prefixes `query: ` and `passage: ` (spec D2).
- Chroma collection becomes `docite_chunks_v2`; the old `docite_chunks` is no longer read and is not deleted (spec §6).
- Query embedding latency ≤ 100 ms on this laptop (spec §6 gate). A miss stops the phase for a decision.
- Every Chroma operation keeps `where` with `tenant_id` (and `document_id $in` ready ids for search).
- Chunking stays 105-word windows with 18-word overlap in this phase, so the eval isolates the embedder change (chunking is Phase 2).
- Migration is additive and nullable: `documents.chunker_version SMALLINT NULL`, revision `20261121_0009`, down revision `20261103_0008`.
- The re-ingest script runs only with the API stopped (Chroma `PersistentClient` is not process-safe), and processes one document at a time.
- No Groq calls in this phase's eval runs (retrieval only; ROUGE-L is compared again in Phase 3).
- No commits unless the user asks. `.env` is never printed.

## Review Focus

- A ready document whose re-ingest fails: it must stay `ready` with its old chunk rows, and a rerun must pick it up again (its `chunker_version` is unchanged).
- A document deleted while the script is re-ingesting it: no chunk rows are written and its new vectors are removed.
- The e5 cosine score range is narrow (unrelated passages often score ≥ 0.7): keeping the MiniLM threshold 0.35 would never refuse. The recalibrated threshold must be in config before the phase ends.
- Prefixes must not leak into stored text (Chroma `documents`, PostgreSQL `chunks.content`, citation excerpts).
- Mixed-model vectors: nothing may read `docite_chunks` after the switch (same 384 dimensions, so no error would show).

---

### Task 1: Embedder spike (gate)

**Files:**
- Create: `evals/.work/spike_e5.py` (git-ignored scratch; results go to the ledger and the Phase 1 report)

- [ ] **Step 1: Register and load.** `TextEmbedding.add_custom_model(model="intfloat/multilingual-e5-small", pooling=PoolingType.MEAN, normalization=True, sources=ModelSource(hf="intfloat/multilingual-e5-small"), dim=384, model_file="onnx/model.onnx")`, then `TextEmbedding("intfloat/multilingual-e5-small")`. Record the ONNX file path that works and whether a second `add_custom_model` call raises.
- [ ] **Step 2: Measure.** Query latency: 50 Vietnamese questions from `questions.jsonl`, each `"query: " + text`, after one warm-up; report p50/p95 ms. Passage throughput: all 105-word windows of `t3-d1` (424 pages) with `"passage: "`; report seconds per 100 pages. Also print the cosine of 5 answerable questions vs their ground-truth page window and vs a random window of another document (score range for the threshold).
- [ ] **Step 3: Gate.** Expected: query p95 ≤ 100 ms. A miss: stop and ask the user. Ledger the numbers.

### Task 2: e5-small, prefixes and collection v2 in `ai/`

**Files:**
- Modify: `ai/src/docite_ai/config.py`, `ai/src/docite_ai/embeddings/__init__.py`, `ai/src/docite_ai/pipeline.py`
- Test: `ai/tests/test_pipeline_document_scope.py`, `ai/tests/test_embeddings.py` (new)

**Interfaces:**
- Produces: `AIConfig.embedding_model = "intfloat/multilingual-e5-small"`, `AIConfig.chroma_collection = "docite_chunks_v2"`, `AIConfig.chunker_version: int = 1`; `docite_ai.embeddings.register_e5_small() -> None` (idempotent); `pipeline.QUERY_PREFIX = "query: "`, `pipeline.PASSAGE_PREFIX = "passage: "`.

- [ ] **Step 1: Write the failing tests.**
  - `test_retrieve_embeds_query_with_prefix`: with `RecordingEmbedder`, `await pipeline.retrieve("Câu hỏi?", "tenant-a", ["d1"])` → `embedder.calls == [["query: Câu hỏi?"]]`.
  - `test_ingest_embeds_passages_with_prefix_and_stores_plain_text`: monkeypatch `_extract_chunks` to return two `PageChunk`s with texts `"a"`, `"b"` and a recording store with `upsert`; after `ingest_document`, `embedder.calls == [["passage: a", "passage: b"]]` and the stored chunks' texts are `["a", "b"]`.
  - `test_vector_store_uses_v2_collection`: `pipeline._vector_store.collection.name == "docite_chunks_v2"` (with `CHROMA_DIR` at `tmp_path`, set before import as the existing vectorstore tests do).
  - `test_register_e5_small_is_idempotent` (`test_embeddings.py`): calling `register_e5_small()` twice raises nothing and `"intfloat/multilingual-e5-small"` is in `[m["model"] for m in TextEmbedding.list_supported_models()]`.
- [ ] **Step 2: Run to verify they fail.** From `ai/`: `.venv/Scripts/python.exe -m pytest tests/ -q`. Expected: the four new tests FAIL (no prefix, collection `docite_chunks`, no `register_e5_small`).
- [ ] **Step 3: Implement.** `register_e5_small` with the values Task 1 confirmed; it returns early when the model is already listed. `pipeline` calls it before building `_embedder`, builds `ChromaVectorStore(path=..., collection_name=AI_CONFIG.chroma_collection)`, and prefixes only the texts passed to `_embedder.embed`.
- [ ] **Step 4: Run to verify they pass.** Same command plus `.venv/Scripts/ruff.exe check src/ tests/`. Expected: all pass.

### Task 3: `documents.chunker_version`

**Files:**
- Create: `apps/api/app/db/migrations/versions/20261121_0009_document_chunker_version.py`
- Modify: `apps/api/app/models/document.py`, `apps/api/app/workers/ingest_document.py`
- Test: `apps/api/tests/integration/test_ingestion_lifecycle.py`

**Interfaces:**
- Consumes: `AI_CONFIG.chunker_version` (Task 2).
- Produces: `Document.chunker_version: Mapped[int | None]` (`SmallInteger`).

- [ ] **Step 1: Write the failing test.** Extend `test_success_stores_chunk_rows_with_ready_status`: after ingestion, `document.chunker_version == AI_CONFIG.chunker_version`.
- [ ] **Step 2: Run to verify it fails.** From `apps/api/`: `pytest tests/integration/test_ingestion_lifecycle.py -v -m integration`. Expected: FAIL (`AttributeError` / column missing).
- [ ] **Step 3: Implement.** Migration `add_column("documents", sa.Column("chunker_version", sa.SmallInteger(), nullable=True))` and its `drop_column` downgrade; model column; the worker sets `document.chunker_version = AI_CONFIG.chunker_version` in the same transaction that sets `ready`.
- [ ] **Step 4: Apply and verify.** **Confirmation point (user):** `alembic upgrade head` on the dev database (additive, nullable column). Then `alembic check` (expected: no new upgrade operations), the integration file (expected: PASS) and `pytest tests/unit -q`.

### Task 4: Re-ingest

**Files:**
- Modify: `apps/api/app/workers/ingest_document.py`
- Create: `apps/api/scripts/reingest_all.py`
- Test: `apps/api/tests/integration/test_reingest.py`

**Interfaces:**
- Consumes: `Document.chunker_version`, `AI_CONFIG.chunker_version`, `_ingestion_lock`, `run_ingestion`, `delete_document_vectors`.
- Produces: `async def reingest_document(document_id: uuid.UUID, tenant_id: uuid.UUID) -> bool` and `async def reingest_outdated(dry_run: bool = False) -> tuple[int, int]` (selected, succeeded) in the worker module; the script is a thin CLI (`python scripts/reingest_all.py [--dry-run]`, exit code 1 if any document failed).

- [ ] **Step 1: Write the failing tests** (fixture pattern of `test_ingestion_lifecycle.py`; `run_ingestion` monkeypatched to return fixed chunks; the PDF written under `tmp_path`):
  - `test_reingest_replaces_chunks_and_sets_version`: a ready document with `chunker_version=None` and 2 old chunk rows → `reingest_outdated()` returns `(1, 1)`; the document has the new chunk rows only, `chunk_count` matches, `chunker_version == AI_CONFIG.chunker_version`, status `ready`; vectors of that document were deleted before ingestion.
  - `test_reingest_skips_current_version`: a ready document already at the current version → `(0, 0)` and `run_ingestion` not called.
  - `test_reingest_failure_keeps_ready_and_old_chunks`: `run_ingestion` raises → `(1, 0)`; status `ready`, old chunk rows kept, `chunker_version` still `None`.
  - `test_reingest_of_deleted_document_writes_nothing`: the row is deleted after selection (the fake `run_ingestion` deletes it) → no chunk rows for that id and its vectors are deleted again.
  - `test_reingest_dry_run_changes_nothing`: `reingest_outdated(dry_run=True)` returns `(1, 0)`; nothing is called or written.
- [ ] **Step 2: Run to verify they fail.** `pytest tests/integration/test_reingest.py -v -m integration`. Expected: FAIL (`ImportError: reingest_outdated`).
- [ ] **Step 3: Implement.** Selection: `status == 'ready' AND (chunker_version IS NULL OR chunker_version < current)`, ordered by `created_at`, across tenants (system-level, like the recovery sweep); every later query and Chroma call is scoped to that document's tenant. Per document, under `_ingestion_lock`: read `storage_path`, `delete_document_vectors`, `run_ingestion`, then one transaction with `FOR UPDATE`: if still `ready`, delete its chunk rows, insert the new ones, set `chunk_count`, `page_count`, `chunker_version`; otherwise delete its vectors. Exceptions are logged and return `False`. The script docstring states: stop the API first.
- [ ] **Step 4: Run to verify they pass.** The test file, then `pytest tests/ -v` (unit + integration), `ruff check .`, `ruff format --check .`. Expected: all pass.

### Task 5: Eval tooling — threshold override, sweep, comparison

**Files:**
- Modify: `evals/run_eval.py`
- Create: `evals/tools/threshold_sweep.py`, `evals/compare.py`
- Test: `evals/tests/test_run_eval.py`, `evals/tests/test_compare.py`

**Interfaces:**
- Produces: `run_eval.py --threshold FLOAT` (sets `AI_CONFIG.no_source_threshold` before the run; recorded in config); `threshold_sweep.sweep(records: list[dict], questions: dict[str, Question], thresholds: list[float]) -> list[dict]` (per threshold: `threshold`, `recall_at_5`, `no_source_accuracy`, `false_refusal_rate`); `compare.render_comparison(base: dict, new: dict) -> str` (markdown table: metric, base, new, delta, overall and per tenant).

- [ ] **Step 1: Write the failing tests.**
  - `test_sweep_filters_hits_by_threshold`: two records — an answerable one with hits scored `[0.8 relevant, 0.6]` and a no_answer one with `[0.7]`; at threshold 0.75: recall 1.0, no-source accuracy 1.0, false refusal 0.0; at 0.85: recall 0.0, false refusal 1.0.
  - `test_render_comparison_shows_delta`: base recall 0.60, new 0.72 → a row `| Recall@5 | 0.600 | 0.720 | +0.120 |`; leaks > 0 in new → the text contains `LEAK`.
- [ ] **Step 2: Run to verify they fail.** From `evals/`: `../ai/.venv/Scripts/python.exe -m pytest tests -q`. Expected: FAIL (`ModuleNotFoundError`).
- [ ] **Step 3: Implement.** The sweep rebuilds `Hit` tuples from records and reuses `metrics.retrieval.summarize`; CLI `python tools/threshold_sweep.py --label X --from 0.5 --to 0.95 --step 0.01` prints a table. `compare.py --base A --new B` reads `reports/<label>.json` and prints the comparison (also written to `reports/<B>-vs-<A>.md`).
- [ ] **Step 4: Run to verify they pass.** Same command plus `../ai/.venv/Scripts/ruff.exe check .`. Expected: all pass.

### Task 6: Eval run, threshold calibration and docs

**Files:**
- Modify: `ai/src/docite_ai/config.py` (`no_source_threshold`), `docs/DECISIONS.md` (Embeddings, Chunking token limit, Refusal threshold rows), `infra/README.md` or the existing runbook (re-ingest procedure)
- Create: `docs/reports/phase-1-embedder.md`

- [ ] **Step 1: Raw run.** From `evals/`: `../ai/.venv/Scripts/python.exe -u run_eval.py --label phase1-e5 --threshold 0` (fresh index, ~20 min ingest). Expected: leaks 0.
- [ ] **Step 2: Calibrate.** `tools/threshold_sweep.py --label phase1-e5`. Choose the threshold with the highest no-source accuracy whose false refusal rate is ≤ the baseline's; ties → the lower threshold. Set it as `AIConfig.no_source_threshold`; ledger the table row chosen.
- [ ] **Step 3: Final run and comparison.** `run_eval.py --label phase1-e5 --reuse-index` then `compare.py --base baseline --new phase1-e5`. Expected: leaks 0; comparison written.
- [ ] **Step 4: Docs.** Report (objective, spike numbers, comparison table, threshold choice, D4 verdict, risks: threshold is dense-only until Phase 3's reranker; re-ingest needs the API stopped), DECISIONS rows, re-ingest procedure (stop API → `alembic upgrade head` → `python scripts/reingest_all.py --dry-run` → run → start API). **Confirmation point (user):** running the re-ingest on the dev database's real documents is the user's call; the plan does not run it.
- [ ] **Step 5: Full verification.** `ai/`: pytest + ruff; `apps/api/`: `pytest tests/ -v`, `ruff check .`, `ruff format --check .`, `alembic check`; `evals/`: pytest + ruff. Expected: all pass; report actual counts.
