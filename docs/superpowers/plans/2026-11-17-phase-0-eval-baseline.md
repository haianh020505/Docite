# Phase 0: Retrieval Eval Harness and Baseline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an offline retrieval evaluation (corpus, questions, metrics, runner) and record a baseline of the current pipeline before Phases 1–3 change it.

**Architecture:**
- `ai/` gains one public function, `retrieve()`, which is the existing retrieval part of `answer_question` pulled out unchanged.
- `evals/` ingests a manifest of open-licensed PDFs into its own Chroma directory, under synthetic tenant IDs, through the real `pipeline.ingest_document`.
- It then calls `retrieve()` for every question and computes the spec's metrics.
- Retrieval metrics need no Groq call. With `--with-generation`, the runner also calls the real `answer_question` and scores its answer against a reference answer with ROUGE-L (added by user decision, 2026-11-17).

**Tech Stack:** Python 3 (the `ai/.venv` interpreter), PyMuPDF (`fitz`, already installed), the `docite_ai` package, standard library `urllib`/`hashlib`/`json`, and pytest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-12-adaptive-chunking-design.md` (sections 8 "Evaluation" and "Phases": Phase 0).

## Global Constraints

- **Corpus (spec):** "3 simulated tenants. Each has ≥ 3 long PDFs on unrelated topics (≥ 100 pages each) of different layouts, plus one stitched multi-topic PDF. Public-domain or open-licensed sources only. PDFs are not committed; `evals/datasets/README.md` lists source URLs."
- **Questions (spec):** "≥ 40 per tenant, with ground truth (document and pages). About 20% have no answer in the corpus; about 20% are 'confusable' (wording that matches another document of the same tenant)." Fixed mix per tenant: 24 `answerable`, 8 `confusable`, 8 `no_answer`.
- **Metrics (spec):** page-level Recall@5 (a hit if a ground-truth page lies in `[page_number, page_end]`), MRR, no-source accuracy, cross-tenant leaks (must be 0), query latency p50/p95, and ingest time per 100 pages.
- **ROUGE-L (user decision 2026-11-17, matches the DECISIONS row).**
  - Mean ROUGE-L F1 over answerable and confusable questions, scored against the question's `reference_answer`.
  - Tokenization: Vietnamese-aware syllable tokens (NFC, lowercase, `\w+`). A refusal scores 0.
  - No new dependency.
  - Groq is called only with `--with-generation`, and needs `GROQ_API_KEY` in the environment. Never print `.env`.
- **D4 trigger (spec):** wrong-document rate > 10% overall, or > 20% on confusable questions, means two-stage retrieval is reopened.
- **Baseline (spec):** run once on the current pipeline before any change.
- **Synthetic identifiers.** No real tenant data. Tenant IDs are `eval-t1`, `eval-t2`, `eval-t3`; document IDs are `t<N>-d<M>` and `t<N>-mix`. Neither the dev database nor the API is touched.
- **Isolated Chroma.** The eval writes only under `evals/.work/<label>/chroma`, never the dev `CHROMA_DIR`. `CHROMA_DIR` is set before `docite_ai` is imported.
- **Language.** At least half of each tenant's documents are Vietnamese. Each question is written in its document's language. A tenant has at most one legal text: law is an example domain, not a target.
- **Git.** PDFs and `evals/.work/` are git-ignored. No commits unless the user asks (project rule), so commit steps are skipped.
- **Commands.** Run evals tests and the runner with `ai/.venv/Scripts/python.exe`, from `evals/`.

## Review Focus

1. **Chunk covering several pages.** A ground-truth page that falls inside a chunk's range (`page_end > page_number`) must count as a hit. Phase 2 makes such chunks common. Test: Task 2 `test_hit_inside_multi_page_chunk`.
2. **Empty question subset.** A tenant or subset with no questions of one kind must report `None` for that metric, not raise `ZeroDivisionError`. Test: Task 2 `test_empty_subsets_report_none`.
3. **Source PDF changed upstream.** If a downloaded file's checksum does not match the one recorded, the build must fail loudly instead of silently evaluating a different document. Test: Task 3 `test_checksum_mismatch_raises`.
4. **Bad ground truth.** A question that cites an unknown document or a page past the end of the PDF must be rejected before any run. Test: Task 3 `test_validate_rejects_bad_ground_truth`.
5. **Re-running a label.** Re-running the same label without `--reuse-index` must start from an empty index, so vectors are never doubled or mixed with an older run. Test: Task 5 `test_prepare_chroma_dir_resets_unless_reused`.

---

### Task 1: Extract `retrieve()` from `answer_question`

**Files:**
- Modify: `ai/src/docite_ai/pipeline.py` (`answer_question`)
- Test: `ai/tests/test_pipeline_document_scope.py`

**Interfaces:**
- Produces: `async def retrieve(question: str, tenant_id: str, document_ids: list[str]) -> list[RetrievedChunk]`. It returns the hits above `AI_CONFIG.no_source_threshold`, in vector-store order, at most `AI_CONFIG.top_k_dense` of them, and `[]` when `document_ids` is empty (without embedding).
- `answer_question` keeps its signature and behavior and calls `retrieve`.

- [ ] **Step 1: Write the failing test `test_retrieve_drops_hits_below_threshold`.** Use the existing `RecordingEmbedder`/`RecordingStore` fakes. The store returns scores `[0.9, AI_CONFIG.no_source_threshold, 0.1]`. Assert that `await pipeline.retrieve("q", "tenant-a", ["d1"])` returns exactly the first two, in that order. Add `test_retrieve_without_documents_skips_embedding`: with `[]`, the result is `[]` and neither fake was called.
- [ ] **Step 2: Run to verify it fails.** Run (from `ai/`): `.venv/Scripts/python.exe -m pytest tests/test_pipeline_document_scope.py -v`. Expected: FAIL, `AttributeError: ... has no attribute 'retrieve'`.
- [ ] **Step 3: Implement.** Move the empty check, the embedding, the search and the threshold filter from `answer_question` into `retrieve`. `answer_question` then returns `_refusal()` when `retrieve` returns `[]`.
- [ ] **Step 4: Run to verify it passes.** Run: `.venv/Scripts/python.exe -m pytest tests/ -q` and `.venv/Scripts/ruff.exe check src/ tests/`. Expected: all pass. The existing `answer_question` tests stay green.

### Task 2: Retrieval metrics

**Files:**
- Create: `evals/metrics/retrieval.py`
- Test: `evals/tests/test_retrieval_metrics.py`

**Interfaces (all in `evals/metrics/retrieval.py`):**
- Produces:
  - `@dataclass(frozen=True) class Hit: document_id: str; page_number: int; page_end: int`
  - `@dataclass(frozen=True) class GroundTruth: document_id: str; pages: tuple[int, ...]`
  - `@dataclass(frozen=True) class Question: id: str; tenant_id: str; text: str; kind: str; answers: tuple[GroundTruth, ...]; reference_answer: str | None = None`. `kind` is one of `answerable`, `confusable` or `no_answer`.
  - `@dataclass(frozen=True) class QuestionResult: question: Question; hits: tuple[Hit, ...]; latency_ms: float; leaked: int; rouge_l: float | None = None`. `rouge_l` is `None` when generation did not run.
- Produces (in `evals/metrics/rouge.py`):
  - `tokenize_vi(text: str) -> list[str]`: NFC, lowercase, `re.findall(r"\w+", ...)`.
  - `rouge_l_f1(candidate: str, reference: str) -> float`: LCS-based F1 (β = 1) over `tokenize_vi` tokens. Returns 0.0 if either side is empty.
  - `first_relevant_rank(hits, answers) -> int | None` (1-based)
  - `summarize(results: list[QuestionResult]) -> dict[str, float | int | None]`

- [ ] **Step 1: Write the failing tests.** Definitions the tests pin ("answerable" below means kinds `answerable` + `confusable`):
  - `recall_at_5`: the share of answerable questions where `first_relevant_rank <= 5`.
  - `mrr`: the mean of `1/rank` over answerable questions, with 0 when no hit is relevant.
  - `wrong_document_rate`: the share of answerable questions whose top-1 hit exists and whose `document_id` is in none of the ground-truth answers. `wrong_document_rate_confusable` is the same for `confusable` only.
  - `no_source_accuracy`: the share of `no_answer` questions with zero hits. `false_refusal_rate` is the share of answerable questions with zero hits.
  - `cross_tenant_leaks`: the sum of `leaked`.
  - `latency_p50_ms` / `latency_p95_ms`: nearest-rank percentiles.
  - `n_questions`.

  Tests:
  - `test_hit_inside_multi_page_chunk`: `Hit("d1", 3, 5)` against `GroundTruth("d1", (4,))` gives rank 1. `Hit("d1", 3, 3)` against page 4 gives `None`. The right page in the wrong document gives `None`.
  - `test_summarize_known_values`, with four results:
    - Q1 answerable, relevant at rank 2.
    - Q2 confusable, top-1 from a wrong document and no relevant hit.
    - Q3 no_answer with zero hits.
    - Q4 answerable with zero hits.

    Expect `recall_at_5 == 1/3`, `mrr == (0.5 + 0 + 0)/3`, `wrong_document_rate == 1/3`, `wrong_document_rate_confusable == 1.0`, `no_source_accuracy == 1.0` and `false_refusal_rate == 1/3`. Latencies `[10, 20, 30, 40]` give p50 `20` and p95 `40`.
  - `test_empty_subsets_report_none`: `summarize` on only answerable questions has `no_source_accuracy is None` and `wrong_document_rate_confusable is None`. `summarize([])` returns `n_questions == 0` and no exception.
  - `test_summarize_rouge_l`: `rouge_l_f1` is the mean of the non-`None` `rouge_l` of answerable and confusable results, and `None` when all are `None`.
  - In `evals/tests/test_rouge.py`:
    - `test_identical_text_scores_one`.
    - `test_known_lcs_value`: candidate `"a b c d"` against reference `"a c d e f"` gives LCS 3, P = 3/4, R = 3/5, F1 = 2/3.
    - `test_empty_scores_zero`.
    - `test_nfd_and_nfc_match`: `"Hà Nội"` in NFD against NFC scores 1.0.
    - `test_punctuation_and_case_ignored`: `"Điều 5."` against `"điều 5"` scores 1.0.
- [ ] **Step 2: Run to verify they fail.** Run (from `evals/`): `../ai/.venv/Scripts/python.exe -m pytest tests -q`. Expected: FAIL, `ModuleNotFoundError: metrics.retrieval`.
- [ ] **Step 3: Implement** `evals/metrics/retrieval.py` and `evals/metrics/rouge.py` as pure functions with no `docite_ai` import.
- [ ] **Step 4: Run to verify they pass.** Same command; expected all PASS. Then `../ai/.venv/Scripts/ruff.exe check .` passes.

### Task 3: Corpus manifest, build tool and dataset validation

**Files:**
- Create: `evals/datasets/manifest.json`, `evals/dataset.py`, `evals/tools/build_corpus.py`
- Modify: `.gitignore` (add `evals/datasets/pdfs/` and `evals/.work/`), `evals/datasets/README.md`
- Test: `evals/tests/test_dataset.py`

**Interfaces:**
- `manifest.json` shape:
  ```json
  {"tenants": [{"tenant_id": "eval-t1", "documents": [
    {"document_id": "t1-d1", "filename": "...pdf", "url": "...", "license": "...", "sha256": "...", "language": "vi"},
    {"document_id": "t1-mix", "filename": "...pdf", "license": "...", "language": "vi",
     "parts": [{"url": "...", "sha256": "...", "pages": [1, 30]}]}]}]}
  ```
  A document has either `url` or `parts` (stitched). Pages are 1-based and inclusive.
- Produces (in `evals/dataset.py`):
  - `load_manifest(path: Path) -> dict`
  - `pdf_path(document_id: str) -> Path`, which returns `evals/datasets/pdfs/<document_id>.pdf`
  - `verify_sha256(path: Path, expected: str) -> None`, which raises `ValueError` naming the file on a mismatch
  - `load_questions(path: Path) -> list[Question]`, reading JSONL lines `{"id","tenant_id","question","kind","answers":[{"document_id","pages":[...]}],"reference_answer"}`
  - `validate(manifest: dict, questions: list[Question], page_counts: dict[str, int]) -> list[str]`, which returns a list of problems, empty when valid

- [ ] **Step 1: Write the failing tests** in `evals/tests/test_dataset.py`:
  - `test_checksum_mismatch_raises`: write bytes to `tmp_path`, call `verify_sha256` with a wrong digest, and expect `ValueError`.
  - `test_validate_rejects_bad_ground_truth`: with a 2-tenant fixture manifest, a question citing an unknown `document_id`, one citing page `page_counts[d] + 1`, a `no_answer` question with answers, an answerable one without answers, an answerable one without a non-empty `reference_answer`, and a `no_answer` one with a `reference_answer` each produce one problem.
  - `test_validate_enforces_corpus_rules`: a tenant with 2 documents, a non-stitched document under 100 pages, a duplicate `document_id` across tenants, or a tenant with fewer than 40 questions (or not 24/8/8) each produce a problem.
  - `test_validate_accepts_valid_fixture`: the valid fixture gives `[]`.
- [ ] **Step 2: Run to verify they fail.** Run: `../ai/.venv/Scripts/python.exe -m pytest tests/test_dataset.py -q`. Expected: FAIL (`ModuleNotFoundError: dataset`).
- [ ] **Step 3: Implement** `evals/dataset.py`.
- [ ] **Step 4: Implement** `evals/tools/build_corpus.py` (`python tools/build_corpus.py [--print-hashes]`). It:
  - downloads each `url` or part URL with `urllib.request` into `evals/.work/downloads/`, skipping any already present;
  - verifies `sha256`, or with `--print-hashes` prints the digests to paste into the manifest the first time;
  - writes single documents to `pdf_path(id)`;
  - builds stitched documents with `fitz` `insert_pdf(from_page=a-1, to_page=b-1)` per part, in order;
  - prints each document's page count.
- [ ] **Step 5: Choose the corpus and fill `manifest.json`.** Three tenants, each simulating one organization with at least 3 long documents on unrelated topics plus one stitched document.
  - Layouts must differ inside a tenant: plain prose, a textbook with headings, figures and tables, and article- or form-structured text.
  - Licenses accepted, in this order:
    - Vietnamese legal normative documents (not copyright-protected under Article 15 of the Law on Intellectual Property), at most one per tenant;
    - CC BY / CC BY-SA open textbooks and handbooks;
    - public-domain books.
  - Record the URL, license and SHA-256 of each source.
  - Fill the source table in `evals/datasets/README.md` (document_id, title, URL, license, pages, language).
  - **Checkpoint:** show the user the source table and wait for approval before Task 4. The sources decide what every later number means.
- [ ] **Step 6: Run to verify.** Run: `../ai/.venv/Scripts/python.exe tools/build_corpus.py`, then the test file. Expected:
  - every checksum matches;
  - every non-stitched document has ≥ 100 pages;
  - tests PASS.

### Task 4: Question set

**Files:**
- Create: `evals/datasets/questions.jsonl`, `evals/tools/sample_pages.py`
- Test: validation through `validate` (Task 3)

**Interfaces:**
- Consumes: `load_manifest`, `load_questions`, `validate` and `pdf_path` (Task 3).
- Produces: `questions.jsonl`, validated, with 24/8/8 questions per tenant. Page numbers are the 1-based PDF page index, the same as `PageChunk.page_number`.

- [ ] **Step 1: Implement `evals/tools/sample_pages.py`.**
  - Command: `python tools/sample_pages.py <document_id> --n 12 --seed 0 [--grep TERM]`.
  - It writes the `fitz` text of N seeded random non-empty pages to `evals/.work/samples/<document_id>.txt`, each with a page header.
  - `--grep` prints every page of the tenant's documents containing `TERM`, case-insensitive after NFC normalization.
- [ ] **Step 2: Write the questions per tenant, from sampled pages.**
  - **Answerable (24):** spread over every document, the stitched one included, with at least 3 per document. Each one is answerable from the cited pages alone.
  - **Reference answers:** every answerable and confusable question gets a `reference_answer` of 1–3 sentences, in the question's language, written from the cited pages only.
  - **Confusable (8):** wording that shares key terms with another document of the same tenant. The ground truth is the document that actually answers it.
  - **No-answer (8):** in-domain but absent from the corpus. Each one's key term must give no relevant page with `--grep`.
  - Keep a short note per confusable and no-answer question in `evals/.work/notes.md` (not committed).
- [ ] **Step 3: Validate.** Run: `../ai/.venv/Scripts/python.exe -c "import json,fitz,dataset as d; from pathlib import Path; m=d.load_manifest(Path('datasets/manifest.json')); pc={doc['document_id']: fitz.open(d.pdf_path(doc['document_id'])).page_count for t in m['tenants'] for doc in t['documents']}; print(d.validate(m, d.load_questions(Path('datasets/questions.jsonl')), pc))"`. Expected: `[]`.
- [ ] **Step 4: Checkpoint.** Show the user 10 random questions with their cited page text for a spot check, and fix anything they reject.

### Task 5: Eval runner and report

**Files:**
- Modify: `evals/run_eval.py` (replace the stub)
- Test: `evals/tests/test_run_eval.py`

**Interfaces:**
- Consumes:
  - `retrieve` (Task 1), `pipeline.ingest_document` and `pipeline.list_document_vector_ids`;
  - `summarize`, `Hit` and `QuestionResult` (Task 2);
  - `load_manifest`, `load_questions`, `validate` and `pdf_path` (Task 3).
- Produces:
  - CLI `python run_eval.py --label <label> [--reuse-index] [--limit N] [--with-generation]`;
  - `evals/reports/<label>.json`, holding the config, the per-question records and the summaries (overall, per tenant, per kind);
  - `evals/reports/<label>.md`.
- Functions:
  - `prepare_chroma_dir(label: str, reuse: bool) -> Path`
  - `render_report(label: str, config: dict, overall: dict, per_tenant: dict[str, dict], ingest_s_per_100_pages: float) -> str`
- `docite_ai` is imported only inside `main()`, after `os.environ["CHROMA_DIR"]` is set, so the tests never load the model.

- [ ] **Step 1: Write the failing tests.**
  - `test_prepare_chroma_dir_resets_unless_reused` (monkeypatch the work root to `tmp_path`): a file left in the label directory is gone after `reuse=False` and kept after `reuse=True`.
  - `test_render_report_flags_d4_trigger`:
    - `wrong_document_rate=0.12` gives `"D4 trigger: FIRED"`;
    - `0.05` overall with `wrong_document_rate_confusable=0.25` also gives `FIRED`;
    - `0.05` / `0.10` gives `"D4 trigger: not fired"`;
    - `cross_tenant_leaks=1` gives `"LEAK"`.
- [ ] **Step 2: Run to verify they fail.** Run: `../ai/.venv/Scripts/python.exe -m pytest tests/test_run_eval.py -q`. Expected: FAIL (`ImportError`).
- [ ] **Step 3: Implement `main()`.** In order:
  1. Validate the dataset; abort if `validate` returns problems.
  2. Ingest every manifest document of each tenant into the label's Chroma, unless `--reuse-index` and the tenant already has its vectors. Time the ingest of each document.
  3. Run one warm-up `retrieve`.
  4. For each question (the first N if `--limit` is set), time `retrieve(question, tenant_id, that tenant's document IDs)`. Map hits to `Hit(document_id, page_number, page_number)`: there is no `page_end` until Phase 2. Count `leaked` as hits whose `document_id` is not in that tenant's documents.
  5. With `--with-generation`:
     - Abort at the start if `GROQ_API_KEY` is unset.
     - For each answerable or confusable question, call `answer_question(question, tenant_id, document_ids)` and store `rouge_l_f1(answer.text, reference_answer)`. A refusal (`has_source` false) stores 0.0.
     - On a Groq rate-limit error, wait 20 s and retry, at most 3 times. After that, record the question as failed and leave its `rouge_l` as `None`. The report shows the failed count.
     - Store the answer text in the JSON record.
  6. Summarize overall, per tenant and per kind.
  7. Write the JSON and the Markdown. The `config` holds `AI_CONFIG` (embedding model, chunk sizes, `top_k_dense`, threshold).
- [ ] **Step 4: Run to verify.** Run the tests (expected PASS), then a smoke run: `../ai/.venv/Scripts/python.exe run_eval.py --label smoke --limit 5`. Expected: both report files are written and `cross_tenant_leaks` is `0`.

### Task 6: Baseline run and documentation

**Files:**
- Create: `docs/reports/phase-0-eval-baseline.md`
- Modify:
  - `docs/DECISIONS.md` (the "Quality evaluation" rows Data, Metrics and CI)
  - `evals/README.md`
  - `evals/metrics/README.md`

- [ ] **Step 1: Run the baseline.** Run: `../ai/.venv/Scripts/python.exe run_eval.py --label baseline --with-generation`. Expected: it completes with `cross_tenant_leaks == 0`. Any leak is a security defect: stop and report.
- [ ] **Step 2: Write the report.** `docs/reports/phase-0-eval-baseline.md` covers:
  - the objective;
  - a corpus summary (tenants, documents, pages, languages, licenses);
  - the overall and per-tenant table of every metric;
  - the D4 verdict;
  - ingest time per 100 pages;
  - the pipeline config used;
  - unresolved risks: self-written questions are optimistic, so only comparisons between configurations count, and with page-level ground truth on 105-word windows recall is a lower bound for later chunkers;
  - next decisions: Phase 1.
- [ ] **Step 3: Update `DECISIONS.md`, Quality evaluation section.**
  - **Data:** open-licensed public PDFs, 3 simulated tenants, manifest with checksums, PDFs not committed.
  - **Metrics:** the spec's list, the D4 trigger, and ROUGE-L F1 (syllable tokens, against reference answers, only with `--with-generation`).
  - **CI:** not run in CI (downloads, model load, Groq cost).
  - Update `evals/README.md` (run commands, layout) and `evals/metrics/README.md`.
- [ ] **Step 4: Full verification.**
  - From `evals/`: `../ai/.venv/Scripts/python.exe -m pytest tests -q` and `../ai/.venv/Scripts/ruff.exe check .`.
  - From `ai/`: `.venv/Scripts/python.exe -m pytest tests/ -q` and `.venv/Scripts/ruff.exe check src/ tests/`.

  Expected: all pass. Report the actual counts.
