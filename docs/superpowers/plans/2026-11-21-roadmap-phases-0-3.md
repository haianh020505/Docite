# Roadmap: rest of Phase 0, then Phases 1–3

> Overview for approval, not an implementation plan. Each phase gets its own detailed plan
> (superpowers:writing-plans) right before it starts, executed Native, as Phase 0 was.

**Spec:** `docs/superpowers/specs/2026-11-12-adaptive-chunking-design.md`
**Phase 0 plan / ledger:** `docs/superpowers/plans/2026-11-17-phase-0-eval-baseline.md`,
`.superpowers/sdd/2026-11-17-phase-0-eval-baseline/progress.md`

## Working rules (all phases)

- One detailed plan per phase, approved before work starts; TDD per task; a ledger per plan
  with a `RESUME STATE` line after every step so a stopped run resumes, never restarts.
- Every phase ends with an eval run (`evals/run_eval.py --label <phase>`), a comparison with
  the previous label, a `docs/reports/` report and the DECISIONS rows the spec names.
- An eval run that reports `cross_tenant_leaks > 0` stops the phase (security defect).
- No commits or pushes unless asked. No Docker, Redis, extra workers. `.env` is never printed.
- Final whole-branch review on the most capable model at the end of each phase.

## Phase 0 — finish (current)

| Step | Content | Gate |
|---|---|---|
| T5 smoke | `run_eval.py --label smoke --limit 5` | **Done 2026-11-21**: reports written, leaks 0, ingest 45.1 s / 100 pages (2,177 pages ≈ 16 min), retrieval p50 44 ms |
| T6 baseline | `run_eval.py --label baseline --reuse-index --with-generation` (+ retrieval-only `baseline-retrieval`) | **Done 2026-11-21**: leaks 0, Recall@5 0.760, MRR 0.682, D4 not fired, no-source accuracy 0.000; `docs/reports/phase-0-eval-baseline.md` |
| T6 docs | `docs/reports/phase-0-eval-baseline.md`, DECISIONS "Quality evaluation" rows, `evals/README.md`, `evals/metrics/README.md` | ruff + pytest green in `evals/` and `ai/` |
| Review | Fresh-context review of all Phase 0 files, one fix pass | Critical/Important fixed with a failing test first |

Output: the baseline numbers every later phase is compared with, and the D4 verdict.

## Phase 1 — embedder e5-small, collection v2, re-ingest

| Task | Content | Gate / evidence |
|---|---|---|
| 1.1 Spike | Register `intfloat/multilingual-e5-small` in FastEmbed (`add_custom_model`, mean pooling, normalized); measure query latency and passage throughput on this laptop | Query embedding ≤ 100 ms (spec). Throughput recorded for the Phase 2 gate |
| 1.2 Switch | `AI_CONFIG.embedding_model` → e5-small; `query: ` / `passage: ` prefixes in `retrieve` / `ingest_document`; Chroma collection `docite_chunks_v2` (old one no longer read) | Unit tests: prefixes applied; v2 collection used; tenant filter unchanged |
| 1.3 Re-ingest | `apps/api/scripts/reingest_all.py`: re-runs ingestion from the stored PDF for each `ready` document, one at a time through the existing `_ingestion_lock` | Integration test on a disposable DB; dry-run on dev DB only with approval |
| 1.4 Eval | `run_eval.py --label phase1-e5` vs `baseline` | Recall@5 / MRR / wrong-document rate compared; leaks 0 |
| 1.5 Docs | `docs/reports/phase-1-embedder.md`, DECISIONS "Embeddings" row | ruff + pytest green (`ai/`, `apps/api/`, `evals/`) |

Spec conflict to rule on (decision C): the re-ingest script selects documents by
`chunker_version`, but the spec adds that column in Phase 2's migration.

## Phase 2 — adaptive chunking

> **Superseded on 2026-11-30** by `2026-11-30-phase-2-doc-type-chunking.md` (document-type chunking), done 2026-12-03: report `docs/reports/phase-2-doc-type-chunking.md`. The table below is history.
>
> **Phase 2b, code done 2026-12-23** (`2026-12-21-procedure-report-chunking.md`): `report` type and lowercase embedding. Report `docs/reports/phase-2b-procedure-report-chunking.md`. Phase 3 compares against its numbers, not Phase 2's.

| Task | Content | Gate / evidence |
|---|---|---|
| 2.1 Vendor | Copy 4 upstream files at `ea87ce8` into `ai/src/docite_ai/chunking/_vendor/adaptive_chunking/` + LICENSE + `VENDORED.md`; deps `pandas`, `tiktoken`, `pymupdf4llm` (decision B) | Vendored files import without torch/spaCy |
| 2.2 Parser adapter | `pymupdf4llm.to_markdown(page_chunks=True)` → `full_text`, `pages`, `split_points`, `titles`; NFC first; Unicode list markers | Tests on a small fixture PDF |
| 2.3 Candidates + selector | `recursive_256`, `recursive_448`, `page`; gap repair/check; SC, BI, ICC, DCC with weights 0.25; ties → `recursive_256`; memoized embedder adapter | Tests: selector argmax and tie rule; no text lost |
| 2.4 Chunk output | Header `passage: {title} › {section}` (≤ 48 tokens); `PageChunk.page_end`, `section_path`; Chroma metadata | Tests: header length cap; page_end stored |
| 2.5 Storage | One additive Alembic migration: `documents.chunk_method`, `documents.chunker_version`, `chunks.section_path` | `alembic check` clean; integration tests |
| 2.6 CPU gate | 300-page PDF full adaptive ingest on this laptop | ≤ 10 min. Miss → sample pages for ICC/DCC (`shortcut:`); still a miss → stop and decide. Today's MiniLM ingest is ≈ 2.3 min per 300 pages; adaptive embeds 3 candidates + sentences + DCC windows with a longer-context model, so the margin is roughly 4×; Phase 1's throughput spike tells early whether it fits |
| 2.7 Eval | Runner gets `--force-method` and real `page_end`; run adaptive and each forced candidate | Adaptive kept only if not worse than the best single candidate on Recall@5 |
| 2.8 Docs | Report, DECISIONS "Chunking" row, new D5 row with vendored commit | Green checks |

## Phase 3 — hybrid retrieval

| Task | Content | Gate / evidence |
|---|---|---|
| 3.1 BM25 | Corpus from Chroma `get` (tenant filter, ready ids), headers re-applied; LRU of 8 tenants keyed by `(tenant_id, frozenset(ids))` | Tests: tenant isolation, cache rebuild on new doc. Latency/memory measured |
| 3.2 RRF | Dense top 30 + BM25 top 30 → RRF k=60 → top 20 | Unit test on known rankings |
| 3.3 Reranker | CPU benchmark `jina-reranker-v2-base-multilingual` (FastEmbed, CC-BY-NC) vs `bge-reranker-v2-m3` (torch); wire the winner via `RERANKER_MODEL` (decision D) | Latency/RAM table |
| 3.4 Threshold | Calibrate the no-source threshold on the eval (no-source accuracy vs false refusal) | Chosen value + curve in report |
| 3.5 Eval + docs | `--label phase3-hybrid` vs phase 2; DECISIONS sparse-retrieval row; D4 row | Leaks 0; green checks |

## Decisions needed from you

| # | Decision | Recommendation |
|---|---|---|
| A | How the baseline run gets `GROQ_API_KEY` | You set it in the shell (`$env:GROQ_API_KEY = ...`) before I run; the runner never reads or prints `.env` |
| B | Dependencies for Phase 2: `pymupdf4llm` (AGPL, same licensor as PyMuPDF already used; already installed but undeclared), `pandas`, `tiktoken` | Accept |
| C | When `documents.chunker_version` arrives | Move that one column into Phase 1 (small migration) so the re-ingest script works from the start |
| D | Reranker license: jina is CC-BY-NC (fine for a course project, not for commercial use) | Benchmark both, prefer jina for course use; record the license limit in DECISIONS |
| E | CPU gate (query ≤ 100 ms, 300-page adaptive ingest ≤ 10 min) and the fallback on a miss | Accept the spec's values and fallback |
| F | `t1-d1` (Luật Doanh nghiệp) contains the law twice; the copies take two top-5 slots with identical scores | Keep it: it is realistic (real uploads duplicate) and both copies are ground truth; note it in the baseline report |
| G | `torch` and `sentence-transformers` are declared in `ai/pyproject.toml` but unused by `ai/src` | Leave for now; revisit in Phase 3 (only the bge fallback needs torch) |

**Decided 2026-11-21.** A: the eval wrapper `evals/.work/run_with_groq.py` loads only `GROQ_*` from
`apps/api/.env` (values never printed); the generation model is `openai/gpt-oss-120b` (DECISIONS LLM row).
B, C, D, E, F, G: accepted as recommended.
