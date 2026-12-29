# evals — Offline Quality Evaluation

Separate from unit tests. Measures the AI pipeline (`ai/`) on a public corpus with
hand-written questions, so configurations can be compared phase by phase.

**Belongs here:** the corpus manifest and questions, metric code, the runner, its tests.
**Must NOT go here:** real tenant documents, real organization names, PDFs (downloaded, not
committed), reports (`reports/`, git-ignored) or any secret.

## Layout

| Path | Content |
|---|---|
| `datasets/manifest.json` | `eval-t1..3` × 4 documents, slide tenant `eval-t4` × 3 decks, procedure tenant `eval-t5` × 3, report tenant `eval-t6` × 3, sources, SHA-256 (see `datasets/README.md`) |
| `datasets/questions.jsonl` | 300 questions (180 `tune`, 120 `holdout`): kind, `split`, ground-truth document/pages, reference answer, `must_contain` (t5, t6), `column_name` (t6) |
| `dataset.py` | Load and validate manifest and questions |
| `metrics/` | Page-level retrieval metrics and ROUGE-L |
| `run_eval.py` | Runner: ingest, retrieve, score, write `reports/<label>.{json,md}` |
| `tools/` | `build_corpus.py` (download + verify), `sample_pages.py` (question writing), `bench_chroma.py` (Chroma speed on this machine), `capture_landing_samples.py` and `render_landing_pages.py` (the three samples and the 282 page pictures of the landing page) |
| `.work/` | Git-ignored scratch: downloads, Chroma indexes per label, logs |

## Run

From `evals/`, with the API's virtual environment from the root README (any environment with
`docite-ai[dev]` works):

```powershell
../apps/api/.venv/Scripts/python.exe tools/build_corpus.py          # once: download + verify PDFs
../apps/api/.venv/Scripts/python.exe -m pytest tests -q             # unit tests
../apps/api/.venv/Scripts/python.exe run_eval.py --label smoke --limit 5
../apps/api/.venv/Scripts/python.exe run_eval.py --label phase2-g448 --general-max-tokens 448
../apps/api/.venv/Scripts/python.exe run_eval.py --label phase2-g448 --general-max-tokens 448 --reuse-index --with-generation
```

- `build_corpus.py` downloads about 70 MB for `eval-t1..3`, then needs the slide decks of `eval-t4` in
  `data/raw/`. They are not in the repository, so on a fresh clone it stops there with
  `FileNotFoundError`. The first three tenants are complete by then: score them with
  `--tenant eval-t1 --tenant eval-t2 --tenant eval-t3`.
- `--tenant <tenant_id>` (repeatable) ingests and scores only those tenants, e.g.
  `run_eval.py --label phase2-t4-baseline --tenant eval-t4`; the default is every tenant.
- `--kind <kind>` (repeatable) scores only `answerable`, `confusable` or `no_answer` questions, e.g.
  `run_eval.py --label notfound --with-generation --kind no_answer`; the default is every kind.
- `--split tune` or `--split holdout` scores only that part; the default is all 300 questions. Reports
  up to 2026-12-26 used the 180 `tune` questions, so compare with them on `--split tune`. Choose settings
  on `tune` and use `holdout` only to check the result: `tools/threshold_sweep.py` skips it.
- `--general-max-tokens N` (at most 448) overrides `AI_CONFIG.general_max_tokens` for the run
  and is recorded in the report config; without it the config default (256) is used.
- `--table-target-tokens N` (at most 448) does the same for `AI_CONFIG.table_target_tokens`, the size
  table rows are packed to in `report` documents.
- `--doc-type TYPE` forces one document type for every document of the run; without it each
  document's type is detected.
- `--unaccented` strips the Vietnamese accents from every question before asking it
  (`thoi han nop ho so`) and is recorded in the report config.
- The Chroma index for a label lives in `.work/chroma/<label>/` and is rebuilt unless
  `--reuse-index`; with it, only documents missing from the index are ingested.
  `--reuse-index` refuses to run unless `reports/<label>.json` exists with the same
  `general_max_tokens`, `table_target_tokens` and `doc_type`, so labels built by chunker 1 (`baseline`, `phase1-e5`) cannot be reused.
- `--with-generation` needs `GROQ_API_KEY` in the environment and calls Groq once per
  selected question that has a hit (rate-limit errors: 3 retries 20 s apart, then counted as failed).
- `tools/capture_landing_samples.py` asks the landing page's three questions with the real pipeline
  (3 Groq calls) and rewrites `apps/web/src/content/landingSamples.ts`. It writes nothing unless the
  first two answers have exactly one source and the third has none. Read the result against the PDFs.
- A report with `cross_tenant_leaks > 0` is a security defect, not a quality result.
- Only comparisons between configurations are meaningful: the questions are written by us.
