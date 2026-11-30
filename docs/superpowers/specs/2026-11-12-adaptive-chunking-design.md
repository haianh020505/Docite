# Adaptive chunking and hybrid retrieval — design

Date: 2026-11-12. Status: draft for review (revision 2).
**2026-11-30: D5 and the Adaptive Chunking method are superseded by
`2026-11-30-doc-type-chunking-design.md`.** D1–D4, the header idea, §8 evaluation and Phase 3 still apply.
Research basis: `reports/Chunking cho RAG đa tenant.md` and `research_notes/Chunking cho RAG đa tenant/`.
Method source: Adaptive Chunking (De Moura Junior, Lelong, Blangero, LREC 2026, arXiv 2603.25333),
code at https://github.com/ekimetrics/adaptive-chunking (MIT), read at commit `ea87ce8`.
Depends on: `docs/superpowers/plans/2026-11-12-document-lifecycle-integrity.md`
(`answer_question(question, tenant_id, document_ids)` searches only ready documents).

## Problem

A tenant is an enterprise library: many long PDFs (hundreds of pages), each on
an unrelated topic, plus single PDFs that contain many topics. Document types
are not known in advance. The current pipeline cuts each page into 105-word
windows with 18-word overlap, embeds them with a 128-token model and runs dense
search only. The windows ignore document structure, a short window does not say
which document or section it belongs to, and English or NFD text can overflow
the 128-token limit.

## Decisions taken

| # | Decision |
|---|---|
| D1 | No department permissions. Every tenant member can query every ready tenant document |
| D2 | Embedder becomes `intfloat/multilingual-e5-small` (384 dimensions, 512 tokens), with `query: ` / `passage: ` prefixes |
| D3 | Keep `rank_bm25` for sparse retrieval |
| D4 | No document-routing stage (no document cards) for now. Every chunk carries a document/section header. The eval measures the wrong-document rate; two-stage retrieval is reconsidered only if that metric fails its threshold |
| D5 | Chunking uses the Adaptive Chunking method. Several candidate chunkings are produced for each document and scored with intrinsic metrics, and the best-scoring one is kept. There are no hand-written document-type rules |

## How Adaptive Chunking works (as implemented upstream)

1. Parse the PDF to Markdown. Headings become `#` lines, and paragraph/table/list blocks give the `split_points`.
2. Split the document with several methods. The paper's pool:

   | Method | Description |
   |---|---|
   | page | One chunk per page |
   | sentence | Sentence-based |
   | LangChain recursive | Default settings and 1100 tokens |
   | Own recursive | 1100 and 600 tokens |
   | Semantic | Embedding-based |
   | LLM-regex | An LLM writes a document-specific split regex |

   Oversized chunks are then split and tiny ones merged.
3. Score each method on the document with five metrics:

   | Metric | Measures |
   |---|---|
   | Size Compliance (SC) | Share of chunks within the token bounds |
   | Intrachunk Cohesion (ICC) | Similarity between a chunk's sentences and the chunk embedding |
   | Document Contextual Coherence (DCC) | Similarity between a chunk and a surrounding text window |
   | Block Integrity (BI) | Share of parser blocks not cut in half |
   | References Completeness (RC) | Coreference chains not broken across chunks |

4. Combine the metrics by weighted mean with equal weights 0.2 (`paper/analysis.py::find_best_method`) and take the argmax per document.

Reported result (English corpus, 33 documents): retrieval completeness 67.7 vs 58.1 (LangChain recursive), and answered queries 65/99 vs 49/99.

## What must change for Docite (findings from the code)

| Upstream assumption | Problem here | Adaptation |
|---|---|---|
| RC uses `maverick-coref` and spaCy `en_core_web_sm` | English only, CC BY-NC-SA, needs a GPU | Drop RC. Four metrics with equal weights of 0.25 |
| ICC/DCC use `jina-embeddings-v3` (8,192 tokens, CC-BY-NC); DCC windows are 3,000 tokens | Not our embedder; e5-small truncates at 512 | Pass our e5-small through a small adapter exposing `encode(...)`. DCC `window_context_tokens=480` |
| Chunk sizes 600/1100 tokens counted with `tiktoken` (GPT-4o) | Exceed e5-small's 512-token limit; wrong tokenizer | Every `count_tokens_func` / `length_function` is the e5 tokenizer. Candidate sizes ≤ 448 |
| `split_documents_from_dir(skip_non_english=True)` | Would silently drop Vietnamese documents | Not used. Docite calls the splitter and metric functions directly |
| Package core depends on `sentence-transformers` (torch), spaCy, scikit-learn, langdetect; not on PyPI (v0.1.0, alpha) | Pulls torch into an ONNX/FastEmbed stack | Vendor the four needed core files (see below) instead of installing the package |
| List-marker separator `[A-Za-z0-9]{1,4}[.)]` | Misses Vietnamese markers such as `đ)` | Use `[^\W_]{1,4}[.)]` (Unicode letters) |
| Paper's gains were measured on English, 5 metrics, 600/1100 sizes | Not guaranteed for our variant | The eval compares adaptive against the best single fixed method (see §7) |

## Design

### 1. Integration: vendored core

- Copy `splitters.py`, `metrics.py`, `postprocessing.py` and `chunking_utils.py` from commit `ea87ce8` unchanged into `ai/src/docite_ai/chunking/_vendor/adaptive_chunking/`, with the upstream `LICENSE` and a `VENDORED.md` giving the commit and source URL. The module-level imports these files need are numpy, pandas and tiktoken. Torch, spaCy and scikit-learn are imported lazily only inside functions Docite does not call.
- New `ai/` dependencies: `pandas`, `tiktoken`, `pymupdf4llm`.
- Rejected alternative: `adaptive-chunking @ git+...` as a pip dependency. It is simpler to update, but it installs torch, sentence-transformers and spaCy.

### 2. Parsing

- `pymupdf4llm.to_markdown(doc, page_chunks=True)` gives per-page Markdown, with headings detected from font size. This is the same parser family as upstream `PyMuPDFParser`, and it has the same AGPL licensor as the PyMuPDF already in use.
- A small Docite adapter builds the upstream document shape in memory:
  - `full_text`;
  - `pages {page_no: markdown}`;
  - `split_points` (block boundaries at blank lines);
  - `titles [{title, start, end, level}]` from `#` lines (a title spans until the next heading of the same or higher level).
- All text is NFC-normalized before any of this.
- A PDF without extractable text keeps today's behavior (no chunks; OCR is out of scope).

### 3. Candidate pool and selection

| Candidate | Construction |
|---|---|
| `recursive_256` | `RecursiveSplitter(chunk_size=256, chunk_overlap=0, separators=SEPARATORS, is_separator_regex=True, attach_separator_to="start", merging="to_chunk_size", merging_order="forward", length_function=e5_tokens)` |
| `recursive_448` | Same, with `chunk_size=448` |
| `page` | One chunk per page, then `split_oversized_chunks(max 448)` and `merge_small_chunks_to_neighbours(min 64, max 448)` |

- `SEPARATORS`: the paper's list (Markdown headings `#`…`######`, list markers, bullets, blank line, newline, sentence end, comma, space), with the list-marker class widened to Unicode as noted above.
- Every candidate then runs `repair_gaps_between_chunks` and must pass `check_chunk_gaps` (upstream guarantees no text is lost). A candidate that fails is dropped and logged.
- Scores per candidate:

  | Metric | Inputs |
  |---|---|
  | SC | min 64, max 448 |
  | BI | parser `split_points` |
  | ICC | sentence split points from the parser blocks |
  | DCC | window 480 tokens |

  The selector is a weighted mean with equal weights of 0.25 (a few lines in Docite, mirroring `find_best_method`), and the argmax wins. Ties go to `recursive_256`.
- LLM-regex and semantic candidates are not in the pool: they need one LLM call or a GPU per document. They can be added later as further candidates if the eval shows the pool is too narrow.
- The embedder adapter memoizes `text -> vector` within one document's ingestion, so sentences shared by the candidates are embedded once.

### 4. Chunk output

- Per chunk: `chunk_text`, `chunk_pages` (`get_page_info`) and `titles_context` (`get_title_info`: the enclosing headings that are not inside the chunk).
- Embedded and BM25 text: `passage: {document title} › {titles_context}\n{chunk_text}`.
  - The document title is the PDF metadata title, or else the filename without extension.
  - The header is cut to 48 e5 tokens, so 448 + 48 stays under 512.
- Stored chunk text is `chunk_text` only, so citation excerpts show body text.
- `page_number` is the first page of `chunk_pages`, and Chroma metadata also carries `page_end` (used by the eval page-hit check). The citation UI keeps showing one page for now.

### 5. Storage changes (one additive Alembic migration, nullable columns)

| Table | New column |
|---|---|
| `documents` | `chunk_method VARCHAR(32) NULL` (winning candidate) |
| `documents` | `chunker_version SMALLINT NULL` |
| `chunks` | `section_path TEXT NULL` (`titles_context`) |

Chroma metadata gains `section_path` and `page_end`. `PageChunk` gains `section_path` and `page_end`. `ingest_document` also returns the chosen method. Candidate scores are logged at INFO, not stored.

### 6. Embedder switch and re-ingestion

- e5-small is registered in FastEmbed with `TextEmbedding.add_custom_model` (ONNX from the model's Hugging Face repo, mean pooling, normalized).
- **Spike first**, on the dev laptop CPU, with a 300-page PDF:

  | Measurement | Acceptance |
  |---|---|
  | Query embedding latency | ≤ 100 ms |
  | Full adaptive ingest (parse + 3 candidates + metrics + final embedding) | ≤ 10 minutes |

  If ingest misses the target, the first lever is to compute ICC/DCC on a fixed sample of pages (a `shortcut:` comment). If it still misses, stop and decide again.
- MiniLM and e5-small both have 384 dimensions, so mixed vectors would not raise an error; they would give silently wrong results. The Chroma collection therefore moves to `docite_chunks_v2`, and the old collection is no longer read.
- `scripts/reingest_all.py` (API side) re-runs ingestion from the stored PDF for every `ready` document whose `chunker_version` is null or older than the current one. It runs one document at a time through the existing ingestion lock, and is run manually after deploy.

### 7. Retrieval (completes the pipeline already listed in DECISIONS)

```text
question (NFC) -> "query: " embedding
  -> dense top 30   (where tenant_id AND document_id $in ready ids)
  -> BM25 top 30    (same ready ids)
  -> RRF (k = 60) -> top 20 -> cross-encoder rerank
  -> threshold (calibrated on eval) -> top 5 chunks -> Groq -> citations
```

- **BM25 corpus.** It is loaded from Chroma `get(where=tenant filter, include documents+metadatas)`, with headers re-applied, not from PostgreSQL. This keeps `ai/` free of database access, and the text is already in Chroma.
  - The cache key is `(tenant_id, frozenset(ready document ids))`, so a new or deleted document forces a rebuild without invalidation hooks.
  - At most 8 tenants are cached (LRU), with a `shortcut:` comment. The DECISIONS sparse-retrieval row is updated to match.
- **Neighbor expansion** (adding the chunks before and after a hit) is not built now. Chunks of 256–448 tokens are already reasonable LLM context. It is added only if the eval shows answers missing adjacent context.
- **Reranker:** the model choice follows the existing DECISIONS row (CPU benchmark of the jina candidate). This spec only wires it in.
- **Query variants (multi-query):** out of scope (an extra LLM call per question; separate decision).

### 8. Evaluation (`evals/`, currently a stub)

| Item | Content |
|---|---|
| Corpus | 3 simulated tenants. Each has ≥ 3 long PDFs on unrelated topics (≥ 100 pages each) of different layouts, plus one stitched multi-topic PDF. Public-domain or open-licensed sources only. PDFs are not committed; `evals/datasets/README.md` lists source URLs |
| Questions | ≥ 40 per tenant, with ground truth (document and pages). About 20% have no answer in the corpus; about 20% are "confusable" (wording that matches another document of the same tenant) |
| Metrics | Page-level Recall@5 (hit if a ground-truth page lies in `[page_number, page_end]`), MRR, no-source accuracy, cross-tenant leaks (must be 0), query latency p50/p95, ingest time per 100 pages |
| Adaptive check | Same eval with adaptive selection vs each single candidate forced for all documents. Adaptive is kept only if it is not worse than the best single candidate on Recall@5 |
| D4 trigger metric | **Wrong-document rate**: the share of answerable questions whose top-1 chunk comes from the wrong document. If it is > 10% overall or > 20% on confusable questions, two-stage retrieval is reopened |
| Baseline | Run once on the current pipeline before any change |

## Phases (one plan each, in order)

| Phase | Content |
|---|---|
| 0 | Eval harness, corpus and questions; baseline report |
| 1 | Embedder spike, then the e5-small switch, collection v2 and the re-ingest script |
| 2 | Vendored adaptive-chunking core, parser adapter, candidate pool and selector, migration, metadata, re-ingest; adaptive check in the eval |
| 3 | BM25, RRF, reranker and threshold calibration |

Each phase ends with an eval run and a `docs/reports/` update. DECISIONS rows to update:
- Embeddings and Chunking (Phases 1–2).
- Sparse retrieval corpus (Phase 3).
- A new row recording D4 and its trigger metric.
- A new row recording D5 and the vendored commit.

## Out of scope

- OCR for scanned PDFs.
- Separate table extraction beyond what `pymupdf4llm` emits as Markdown.
- LLM-regex and semantic candidates.
- The RC metric.
- Document cards and routing.
- LLM summaries and contextual-retrieval prefixes.
- Department permissions.
- Query variants.
- Neighbor expansion.

## Risks

- CPU cost: adaptive ingestion embeds every candidate's chunks plus sentences and DCC windows. The Phase 1/2 spike is the gate.
- Our variant (4 metrics, e5-small, sizes ≤ 448, Vietnamese) is not the configuration the paper measured. The adaptive check in the eval decides whether it stays.
- Vendored code does not receive upstream fixes automatically. It is pinned to `ea87ce8` and updated by hand.
- `pymupdf4llm` heading detection relies on font size. On decorative PDFs, headings may be missed (the recursive candidates still work on blank lines and sentences).
- Chunks may span two pages. Citations show the first page until the UI shows ranges.
- The BM25 corpus from Chroma `get` for a very large tenant has unmeasured latency and memory. Phase 3 measures it.
- The eval questions are written by us, so absolute scores are optimistic. Only the comparisons between configurations are meaningful.
