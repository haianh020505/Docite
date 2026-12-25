# evals/metrics — Metric Implementations

**Belongs here:** pure functions computing metrics from results; no I/O, no model loading.
**Must NOT go here:** datasets, reports, or production code.

| File | Metrics |
|---|---|
| `retrieval.py` | `summarize()`: Recall@5 and MRR (a hit counts if a ground-truth page lies in `[page_number, page_end]`), wrong-document rate (overall and confusable), no-source accuracy, false refusal rate, not-found accuracy and false not-found rate (from the generated answers; `n/a` without `--with-generation`), cross-tenant leaks, latency p50/p95 (nearest rank), mean ROUGE-L |
| `rouge.py` | `rouge_l_f1()`: LCS-based F1 on NFC, lowercased Vietnamese syllable tokens |

"Answerable" means kinds `answerable` and `confusable`; `no_answer` questions should return no hits.
"No-source" and "refusal" count retrieval that finds nothing; "not-found" counts answers that say so,
whether or not the model was called.
