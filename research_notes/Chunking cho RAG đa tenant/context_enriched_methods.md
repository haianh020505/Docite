# Context-enriched and alternative-retrieval-unit chunking methods for RAG

Target-system reminder (for feasibility judgments): multi-tenant PDF RAG, Vietnamese + English, dense embedding `paraphrase-multilingual-MiniLM-L12-v2` via FastEmbed (128-token truncation), CPU-only, ChromaDB, hybrid dense + BM25 (rank_bm25) + RRF + multilingual cross-encoder rerank, Groq LLM (rate-limited free/cheap tier), page-level citations, course scale. Research performed 2026-11-12; 16 tool calls.

## 1. Anthropic Contextual Retrieval (Sept 2024): gains, cost, context length, 128-token problem, replications

### Takeaway
Anthropic reports top-20 retrieval failure falling from 5.7% to 3.7% (-35%) with contextual embeddings, to 2.9% (-49%) adding contextual BM25, and to 1.9% (-67%) adding reranking, at about $1.02 per million document tokens with prompt caching. It costs one LLM call per chunk, and each call carries the whole document. Under a 128-token embedder, the 50–100-token context would push most chunk text past truncation. The most transferable result is the large gain on the BM25 side, which has no token limit.

### Cited Findings
- Top-20 retrieval failure rate (1 − recall@20), averaged across datasets/embedders: baseline 5.7%; Contextual Embeddings 3.7% (−35%); Contextual Embeddings + Contextual BM25 2.9% (−49%); + reranking 1.9% (−67%) — [Anthropic, Introducing Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)
- Cost: "$1.02 per million document tokens" one-time with prompt caching. This assumes 800-token chunks, 8k-token documents, 50-token instructions and 100 tokens of context per chunk. Context generator: Claude 3 Haiku — [Anthropic](https://www.anthropic.com/news/contextual-retrieval)
- Generated context is "usually 50-100 tokens", prepended to the chunk before both embedding and BM25 indexing — [Anthropic](https://www.anthropic.com/news/contextual-retrieval)
- Prompt: the whole document goes in `<document>` tags and the chunk in `<chunk>` tags, with the instruction "give a short succinct context to situate this chunk within the overall document for the purposes of improving search retrieval… Answer only with the succinct context and nothing else." — [Anthropic cookbook guide.ipynb](https://raw.githubusercontent.com/anthropics/claude-cookbooks/main/capabilities/contextual-embeddings/guide.ipynb)
- Reranking setup: retrieve top-150, rerank (Cohere), pass top-20. Passing 20 chunks beat 10 or 5. Gemini Text 004 and Voyage embeddings performed best — [Anthropic](https://www.anthropic.com/news/contextual-retrieval)
- Anthropic's own caveats: "Adding generic document summaries to chunks" gave "very limited gains". For a knowledge base under 200k tokens (about 500 pages), put the whole knowledge base in the prompt and skip RAG. Reranking adds latency. Run evals — [Anthropic](https://www.anthropic.com/news/contextual-retrieval)
- Datasets evaluated: codebases, fiction, ArXiv papers, science papers. All are English. No multilingual evaluation is reported — [Anthropic](https://www.anthropic.com/news/contextual-retrieval)
- Cookbook reproduction (9 codebases, 737 chunks, 248 queries; voyage-2 embeddings, Cohere rerank-english-v3.0). Pass@5/10/20: baseline 80.92/87.15/90.06%; contextual embeddings 88.12/92.34/94.29%; contextual + BM25 hybrid 88.86/92.31/95.23%; contextual + reranking 92.15/95.26/97.45%. The notebook is internally inconsistent: a later summary table lists the hybrid as 86.43/93.21/94.99% — [Anthropic cookbook](https://raw.githubusercontent.com/anthropics/claude-cookbooks/main/capabilities/contextual-embeddings/guide.ipynb)
- Cookbook token accounting for contextualizing 737 chunks: 1,223,730 uncached input tokens, 58,161 output tokens (about 79 output tokens per chunk), 176,079 cache-write tokens and 2,267,069 cache-read tokens (61.83% of input read from cache) — [Anthropic cookbook](https://raw.githubusercontent.com/anthropics/claude-cookbooks/main/capabilities/contextual-embeddings/guide.ipynb)
- Independent replication (vendor blog, DenserAI) on Anthropic's dataset (248 queries, 737 chunks), Recall@20:
  - BM25: 70.48 without context → 89.26 with context.
  - Voyage dense: 90.06 → 94.48.
  - Cohere rerank: 94.15 → 96.10.
  - Open-source stack on contextual data (BAAI/bge-en-icl, 4096-dim; jina-reranker-v2-base-multilingual): dense 94.55, rerank 96.30, hybrid + rerank 96.50.
  - Caveats: the train and test sets are identical, there is one run with no variance, the data is small, and it is a vendor blog — [DenserAI blog](https://denser.ai/blog/compare-open-source-paid-models-anthropic-dataset/)
- Academic comparison (Merola & Singh, Univ. Bologna, arXiv 2504.19754, ECIR 2025 workshop) on an NFCorpus subset. Contextual retrieval "preserves semantic coherence more effectively but requires greater computational resources." Late chunking "offers higher efficiency but tends to sacrifice relevance and completeness." Contextual retrieval does best together with rank fusion and reranking — [arXiv 2504.19754](https://arxiv.org/abs/2504.19754) (summarized from the search-result abstract; full tables not read)
- ConTEB benchmark (Conti et al., "Context is Gold to find the Gold Passage", arXiv 2505.24782 / EMNLP 2025). nDCG@10, ConTEB average:
  - "Anthropic Contextual" 72.4 vs. 52.0 for plain ModernBERT-Large.
  - Runtime 1890.94 ms/doc vs. 17.83 ms/doc (described as ~120× slower).
  - Their trained InSeNT + late-chunking model reached 75.6 at 15.26 ms/doc — [arXiv 2505.24782](https://arxiv.org/html/2505.24782v1); [ACL Anthology 2025.emnlp-main.1150](https://aclanthology.org/2025.emnlp-main.1150)

### Inferences
- **The 128-token conflict is real.** paraphrase-multilingual-MiniLM-L12-v2 truncates at 128 tokens in FastEmbed ([fastembed pooled_embedding.py](https://raw.githubusercontent.com/qdrant/fastembed/main/fastembed/text/pooled_embedding.py)). Prepending 50–100 tokens of context leaves roughly 28–78 tokens of actual chunk text in the dense vector. Vietnamese text tokenized by XLM-R's SentencePiece may use more tokens per word (not measured here). Options, none of which I found benchmarked in a source:
  - (a) Put the generated context only into the BM25 document, not the dense input. This captures the biggest measured jump: BM25 R@20 went from 70.48 to 89.26 in DenserAI's replication.
  - (b) Embed the context as a separate vector, or as a separate Chroma record pointing to the same chunk, and fuse it via RRF.
  - (c) Cap the context at about 20–30 tokens, e.g. "Tài liệu X – Mục Y".
  - (d) Switch the embedder to a 512-token model; see section 2.
- **Groq feasibility is weak.** Every call sends the whole document (or a page window) plus the chunk. A 50-page PDF at about 500 tokens/page is ~25k tokens. With ~128-token chunks that is ~200 chunks, so ~200 calls of ~25k input tokens each, ≈5M input tokens per document without prompt caching. That alone likely exceeds a free-tier daily token budget for a single PDF (Groq limits not verified in this session; see Gaps). A cheaper variant would send only a page or section window (e.g., ±1 page, about 1–1.5k tokens) instead of the whole document. That is about 20× cheaper but has no published numbers.
- **Course scale argues against it.** Anthropic's own advice for corpora under 200k tokens is to skip RAG, which hints that the relative benefit of heavy ingestion machinery is lower for small tenant corpora. The project still needs RAG for tenancy and citations, though.

### Gaps
- I found no published replication of Contextual Retrieval with a short-context (≤128-token) embedder, nor with Vietnamese or other non-English corpora.
- I could not verify Groq's current free-tier RPM/TPD limits or whether Groq offers prompt caching for Llama 3.3 70B; these were not fetched this session.
- The DenserAI numbers are vendor-only and not held-out.

## 2. Late chunking (Günther et al., Jina AI, arXiv 2409.04701): numbers, prerequisites, applicability to a 128-token model, multilingual CPU models

### Takeaway
Late chunking gives small average gains (about +3.5% relative nDCG@10 on BEIR subsets) and needs no LLM calls. It requires a long-context mean-pooling embedder that sees the whole document (or large macro-chunks) at once. It therefore does not apply to a 128-token model: the "late" window would be the same 128 tokens as the chunk. FastEmbed's only 8192-token multilingual option, jina-embeddings-v3, is CC-BY-NC-4.0, and FastEmbed does not expose token-level outputs for late chunking.

### Cited Findings
- Prerequisite: "can be implemented in any long-context text embedding model that uses mean pooling", with no extra training. Chunk boundaries are applied to token embeddings after the transformer pass — [arXiv 2409.04701](https://arxiv.org/html/2409.04701)
- nDCG@10, naive → late chunking, fixed 256-token chunks:

  | Dataset | jina-v2-small | jina-v3 | nomic-v1 |
  |---|---|---|---|
  | SciFact | 64.2→66.1 | 71.8→73.2 | 70.7→70.6 |
  | NFCorpus | 23.5→30.0 | 35.6→36.7 | 35.3→35.3 |
  | FiQA | 33.3→33.8 | 46.3→47.6 | 37.0→38.3 |
  | TREC-COVID | 63.4→64.7 | 73.0→77.2 | 72.9→75.0 |

  Averages: fixed-size 52.2→54.0 (+3.46% relative); sentence boundaries 52.4→54.3 (+3.63%); semantic boundaries 52.4→53.8 (+2.70%) — [arXiv 2409.04701](https://arxiv.org/html/2409.04701)
- Late chunking helps most with small chunks. On some reading-comprehension tasks with large chunks, naive chunking won. It is "not useful" on the synthetic Needle/Passkey-8192 tasks. Overlap of 16 tokens gave no clear advantage. Documents longer than the context window use "long late chunking": overlapping macro-chunks — [arXiv 2409.04701](https://arxiv.org/html/2409.04701)
- The paper calls LLM-based contextual chunking "computationally more expensive" and says late chunking needs no extra LLM — [arXiv 2409.04701](https://arxiv.org/html/2409.04701)
- ConTEB independent results (nDCG@10):
  - ModernBERT-Large 52.0 → 61.0 with late chunking.
  - ModernColBERT 59.4 → 59.1 (−0.3, no gain).
  - Per task, Insurance 12.4→41.0 and Football 19.1→54.6, but CovidQA 61.7→40.0 ("Context can add noise").
  - Their trained InSeNT variant reached 75.6 — [arXiv 2505.24782](https://arxiv.org/html/2505.24782v1)
- FastEmbed metadata:
  - paraphrase-multilingual-MiniLM-L12-v2: "128 input tokens truncation", about 50 languages, apache-2.0.
  - paraphrase-multilingual-mpnet-base-v2: 512 tokens, about 50 languages, apache-2.0.
  - intfloat/multilingual-e5-large: 512 tokens, about 100 languages, MIT, needs query/passage prefixes.
  - nomic-embed-text-v1/v1.5: 8192 tokens but English.
  - [fastembed pooled_embedding.py](https://raw.githubusercontent.com/qdrant/fastembed/main/fastembed/text/pooled_embedding.py)
- FastEmbed lists `jinaai/jina-embeddings-v3`: 1024-dim, "multi-lingual (~100), 8192 input tokens truncation", license **cc-by-nc-4.0** — [fastembed multitask_embedding.py](https://raw.githubusercontent.com/qdrant/fastembed/main/fastembed/text/multitask_embedding.py)
- FastEmbed's supported-models page has no BAAI/bge-m3 dense entry, and its ONNX dense list has no 8192-token multilingual model. snowflake-arctic-embed-m-long is 2048 tokens and English — [FastEmbed supported models](https://qdrant.github.io/fastembed/examples/Supported_Models/); [fastembed onnx_embedding.py](https://raw.githubusercontent.com/qdrant/fastembed/main/fastembed/text/onnx_embedding.py)
- BAAI/bge-m3: MIT license, up to 8192 tokens, 100+ languages, dense + sparse + multi-vector — [HF BAAI/bge-m3](https://huggingface.co/BAAI/bge-m3). A third-party ONNX export exists (mirror of aapot/bge-m3-onnx, MIT) — [HF woxpas-ai/bge-m3-onnx](https://huggingface.co/woxpas-ai/bge-m3-onnx)
- Jina's API implements late chunking via a `late_chunking` flag, capped at 8192 total tokens across inputs for v3. This is an API feature, not a FastEmbed one — [Jina v3 migration post](https://jina.ai/de/news/migration-from-jina-embeddings-v2-to-v3) (via search snippet)
- jina-reranker-v2-base-multilingual and jina-colbert-v2 in FastEmbed are also cc-by-nc-4.0 — [FastEmbed supported models](https://qdrant.github.io/fastembed/examples/Supported_Models/)

### Inferences
- Late chunking is not applicable to MiniLM-L12 (128 tokens).
- The only commercially clean, multilingual, long-context candidate is bge-m3 (MIT, 568M-class XLM-R-large backbone; parameter count not verified on the page). It is not packaged in FastEmbed dense, so it would need sentence-transformers or a hand-rolled ONNX runtime with token-level outputs. CPU encoding of 8k-token windows with an XLM-R-large model will be slow (not measured here).
- jina-embeddings-v3 is in FastEmbed, but its non-commercial license is a risk for a "SaaS" product, even at course scale. FastEmbed's `embed()` returns pooled vectors, not token embeddings, so late chunking would need custom ONNX code anyway.
- Changing the embedder means re-embedding all tenants and touches a locked-stack decision ([docs/DECISIONS.md] in the repo). This is out of proportion for a +2–4% nDCG average.

### Gaps
- I did not find bge-m3 or jina-v3 Vietnamese-specific retrieval numbers. The MIRACL/MKQA results on the bge-m3 card are images only.
- I did not measure CPU latency for 8k-token encoding.
- I did not confirm whether a newer FastEmbed release adds bge-m3 dense; only the main-branch files were checked.

## 3. Dense X Retrieval (propositions as retrieval units)

### Takeaway
Indexing LLM-extracted atomic propositions improved passage Recall@5 by +12.0 (SimCSE) and about +9.3–9.7 (Contriever) for unsupervised retrievers, but only +1–3 points for supervised retrievers. It costs a propositionizer pass over every passage and produces about 6× more vectors. Not feasible on Groq rate limits for a per-chunk ingestion pass, and the gains shrink for strong supervised embedders.

### Cited Findings
- Chen et al., "Dense X Retrieval: What Retrieval Granularity Should We Use?", EMNLP 2024 main (arXiv 2312.06648 v3) — [arXiv HTML v3](https://arxiv.org/html/2312.06648v3); [abs](https://arxiv.org/abs/2312.06648)
- Passage-level Recall@5 / Recall@20, average of 5 open-domain QA datasets (passage → sentence → proposition):

  | Retriever | Recall@5 | Recall@20 |
  |---|---|---|
  | SimCSE | 34.3 → 40.9 → 46.3 | 49.1 → 56.8 → 61.7 |
  | Contriever | 43.0 → 47.3 → 52.7 | 62.8 → 66.1 → 70.5 |
  | DPR (supervised) | 57.3 → 59.2 → 59.9 | 69.5 → 71.0 → 72.2 |
  | GTR (supervised) | 65.2 → 66.7 → 68.0 | 76.6 → 78.4 → 79.2 |

  The paper's text says +12.0 / +9.3 Recall@5 (35.0% / 22.5% relative) for the unsupervised retrievers. The table implies +9.7 for Contriever, so the text and table disagree. Recall@20 gains: +10.1 unsupervised, +2.7 supervised — [arXiv 2312.06648v3](https://arxiv.org/html/2312.06648v3)
- Downstream QA (LLaMA-2-7B reader), EM@500 tokens gain of propositions over passages: SimCSE +4.1, Contriever +3.2, DPR +2.7, GTR +2.8 — [arXiv 2312.06648v3](https://arxiv.org/html/2312.06648v3)
- Cost and scale:
  - FactoidWiki holds 41.4M passages (58.5 words avg), 114.2M sentences (21.0 words) and 256.9M propositions (11.2 words). That is about 6.3 propositions per passage and about 6× more vectors.
  - The propositionizer is Flan-T5-Large, fine-tuned on 42,857 GPT-4-generated pairs (F1 0.822).
  - Propositionizing took about 500 GPU-hours on P100s, and the index is about 768 GB.
  — [arXiv 2312.06648v3](https://arxiv.org/html/2312.06648v3)
- Error rates on 50 passages (GPT-4 / Propositionizer): unfaithful 0.7% / 1.3%; not minimal 2.9% / 2.0%; not self-contained 4.9% / 3.1%. The study is English Wikipedia only — [arXiv 2312.06648v3](https://arxiv.org/html/2312.06648v3)

### Inferences
- Propositions average about 11 words, which fits a 128-token embedder well. That is the one attractive property for this system.
- The costs are high for this system: one LLM call per passage (Groq), or a CPU Flan-T5-Large pass (slow, English-only training). The released propositionizer was trained on English and likely does not handle Vietnamese.
- Propositions also lose exact page spans unless each proposition is mapped back to its source chunk and page. Citations would have to point at the parent chunk or page, which effectively makes this a small-to-big setup.
- The gains are smallest for supervised embedders. paraphrase-multilingual-MiniLM is supervised (paraphrase-trained), so expect gains closer to the DPR/GTR rows than the SimCSE rows (an analogy, not measured).

### Gaps
- I found no multilingual or Vietnamese proposition-retrieval evaluation, and no independent critique paper with numbers, in this session's searches.

## 4. Parent-child / small-to-big / auto-merging retrieval

### Takeaway
The pattern is to embed small units and return a larger parent (page or section) to the LLM. It is widely implemented (LangChain ParentDocumentRetriever, LlamaIndex auto-merging) and is the most natural fit for a 128-token embedder feeding a 128k-context LLM with page-level citations. Rigorous published gains are thin, however. The best academic number is small: Small2Big raised faithfulness from 95.74 to 96.67 with no relevancy change, while a sliding window did slightly better.

### Cited Findings
- Wang et al., "Searching for Best Practices in Retrieval-Augmented Generation" (arXiv 2407.01219), lyft_2021 corpus, LLM-Embedder, faithfulness/relevancy: Original 95.74/95.37; Small2Big 96.67/95.37 (small 175 tokens → large 512 tokens, 20-token overlap); Sliding window 97.41/96.85 — [arXiv 2407.01219](https://arxiv.org/html/2407.01219)
- Same paper, chunk size sweep (faithfulness/relevancy): 2048 → 80.37/91.11; 1024 → 94.26/95.56; 512 → 97.59/97.41; 256 → 97.22/97.78; 128 → 95.74/97.22. Faithfulness drops at both extremes — [arXiv 2407.01219](https://arxiv.org/html/2407.01219)
- dsRAG "Relevant Segment Extraction" (RSE) is a dynamic small-to-big variant: it reconstructs contiguous multi-chunk segments. On KITE (0–10, GPT-4o-graded), Top-k averaged 4.72 vs. RSE 6.73. Vendor/open-source author benchmark — [dsRAG README](https://github.com/D-Star-AI/dsRAG)
- Typical sizes cited in practitioner material: parent 512–2048 tokens, child 64–256 tokens. Auto-merging returns the parent when ≥ threshold children hit, e.g. 3 in one implementation, and the LlamaIndex threshold needs per-use-case tuning. These are blogs or glossaries, not evaluations — [barkingiguana](https://barkingiguana.com/writing/parent-document-retrieval-small-chunks-big-context/); [dev.to auto-merging](https://dev.to/rushanksavant/auto-merging-rag-hierarchical-retrieval-4dp1)
- A 2025 blog table claims parent-document ~76%/79%, sentence-window 74%/77% and auto-merging 72%/81% on unclear metrics. Methodology could not be verified, so treat it as anecdotal — [thread-transfer blog](https://thread-transfer.pages.dev/blog/2025-07-29-parent-document-retrieval)

### Inferences
- Parent-child has the best feasibility for Docite. It needs zero LLM calls at ingestion and only extra rows or metadata (a `parent_id`/page number on each child; parent text already exists as page text in PostgreSQL). It costs no extra embeddings. It keeps citations exact because parent = page.
- The retrieval unit stays 128-token-friendly, while Groq receives full pages. Deduplicate parents (several children often hit the same page) and cap the number of parents to respect Groq TPM limits.
- Risk: whole-page parents inflate the prompt. With top-20 children mapping to up to 20 pages at about 500–800 tokens each, the prompt reaches 10–16k tokens. That may hit Groq per-minute token limits, so cap at top 4–6 unique pages after reranking.
- Reranking should run on children (fits the cross-encoder) or on parent windows. The cross-encoder's max length (often 512) would truncate full pages.

### Gaps
- I found no peer-reviewed paper isolating parent-document retrieval with hit-rate/MRR numbers on a public benchmark. LlamaIndex and LangChain docs describe the technique without benchmark numbers (not fetched this session).

## 5. Contextual chunk headers / metadata enrichment (title / section path prepended)

### Takeaway
Deterministic headers ("document title > section heading") are the cheapest form of context: no LLM, about 10–30 tokens. The only measured evidence found is dsRAG's KITE benchmark: CCH alone moved Top-k from 4.72 to 6.04 on average, and CCH with RSE reached 8.42. Gains were largest on corpora where chunks do not name their subject (+3.7 on BVP Cloud). ConTEB shows such missing-context chunks are where plain embedders fail badly.

### Cited Findings
- dsRAG KITE benchmark (0–10 scale), Top-k / RSE / CCH+Top-k / CCH+RSE. Headers contain document-level and section-level context and are prepended before embedding. Author-run benchmark; flag as vendor/open-source-author claim — [dsRAG README](https://github.com/D-Star-AI/dsRAG)

  | Dataset | Top-k | RSE | CCH+Top-k | CCH+RSE |
  |---|---|---|---|---|
  | AI Papers | 4.5 | 7.9 | 4.7 | 7.9 |
  | BVP Cloud | 2.6 | 4.4 | 6.3 | 7.8 |
  | Sourcegraph | 5.7 | 6.6 | 5.8 | 9.4 |
  | Supreme Court | 6.1 | 8.0 | 7.4 | 8.5 |
  | **Average** | **4.72** | **6.73** | **6.04** | **8.42** |

- dsRAG claims FinanceBench 96.6% vs. a vanilla RAG baseline of 32% (their run) or 19% (paper). This uses the full dsRAG stack, not CCH alone — [dsRAG README](https://github.com/D-Star-AI/dsRAG)
- ConTEB shows the failure mode headers target:
  - Insurance-task chunks often name the country only in a section title. ModernBERT-Large scored nDCG@10 12.4 there vs. 41.0 with late chunking and 100.0 with InSeNT.
  - Football/Geography chunks with the entity name removed scored 19.1 and 56.2 base.
  - The paper did not report a simple "prepend title" baseline.
  — [arXiv 2505.24782](https://arxiv.org/html/2505.24782v1)
- Wang et al. list adding titles, keywords and hypothetical questions as chunk metadata but report no numbers ("future work") — [arXiv 2407.01219](https://arxiv.org/html/2407.01219)
- Anthropic found generic document summaries prepended to chunks gave "very limited gains", unlike chunk-specific context — [Anthropic](https://www.anthropic.com/news/contextual-retrieval)

### Inferences
- Headers are highly feasible: zero LLM calls, and the filename/title is already stored.
- PDF section headings need heuristic extraction (font size, bold, numbering like "Điều 5", "Chương II", "1.2"), or fall back to "filename · trang N".
- Keep headers short, around 10–25 tokens, given the 128-token limit.
- Alternatively, put the header in BM25 text and the reranker input only, leaving the dense vector clean. Or use the header as a Chroma metadata filter instead of text.
- For mixed-topic tenants (e.g., a law PDF and a math PDF), headers containing the document title disambiguate short chunks lexically. This helps BM25 most, because document-title terms like "Luật", "Bộ luật Dân sự" or "Giải tích" then match. It also helps the cross-encoder, which sees the header.
- Anthropic's "generic summary" negative result suggests headers help through disambiguation keywords, not semantic summary. Titles and section paths are therefore the right content, not abstracts.

### Gaps
- I found no peer-reviewed, controlled ablation of "prepend title/section path" vs. none on a public benchmark, and none on multilingual/Vietnamese data.

## 6. RAPTOR (hierarchical summaries) and sentence-window retrieval

### Takeaway
RAPTOR adds clustered, LLM-summarized tree nodes. It helps long-document, multi-hop and holistic questions (e.g., QuALITY with GPT-4 at 82.6%, +20% absolute over the prior best per the abstract). It costs LLM summarization calls, which grow linearly with document length, plus clustering. Sentence-window retrieval is cheap and maps naturally onto a 128-token embedder, but I found no rigorous numbers for it. The closest measured relative is the sliding-window result in Wang et al. (faithfulness 97.41 vs. 95.74).

### Cited Findings
- RAPTOR (Sarthi et al., Stanford; arXiv 2401.18059). Abstract: with GPT-4, it improves the best prior QuALITY performance by 20% absolute accuracy — [arXiv abs](https://arxiv.org/abs/2401.18059)
- Build setup:
  - 100-token chunks, kept at sentence boundaries.
  - SBERT multi-qa-mpnet-base-cos-v1 embeddings.
  - GMM soft clustering with UMAP; BIC picks the number of clusters.
  - gpt-3.5-turbo summaries, averaging 131 tokens at a compression ratio of 0.28.
  - Collapsed-tree retrieval beat tree traversal, with a 2000-token budget (about top-20 nodes).
  - Build time and tokens scale linearly with document length; tested up to about 78k tokens on an M1 Mac.
  - 4% of sampled summaries (6/150) had minor hallucinations, with no discernible QA impact.
  — [arXiv 2401.18059 HTML](https://arxiv.org/html/2401.18059)
- RAPTOR vs. baselines:
  - QASPER F1 with GPT-4: RAPTOR 55.7 vs. DPR 53.0 vs. BM25 50.2. With GPT-3: 53.1 vs. 51.3 vs. 46.6.
  - QuALITY accuracy with GPT-3: 62.4 vs. 60.4 (DPR) vs. 57.3 (BM25). With GPT-4: 82.6 test, 76.2 hard subset.
  - NarrativeQA with UnifiedQA: ROUGE 30.87 vs. 29.26 (SBERT without RAPTOR).
  — [arXiv 2401.18059 HTML](https://arxiv.org/html/2401.18059)
- RAPTOR venue: the arXiv page does not state it (commonly cited as ICLR 2024, not verified this session) — [arXiv abs](https://arxiv.org/abs/2401.18059)
- Sentence window: returns the matched sentence plus fixed neighbors (positional), vs. parent-document (structural). Glossary-level sources only — [barkingiguana](https://barkingiguana.com/writing/parent-document-retrieval-small-chunks-big-context/)
- The closest measured analogue is the sliding window in Wang et al. (Original 95.74/95.37 → Sliding window 97.41/96.85 faithfulness/relevancy) — [arXiv 2407.01219](https://arxiv.org/html/2407.01219)

### Inferences
- RAPTOR's 100-token chunks match the 128-token limit, and its 131-token summaries would also roughly fit.
- RAPTOR cost on Groq: about (number of chunks × 0.28) summary calls per tree level. For a 200-chunk PDF, that is roughly 50–60 summarization calls at level 1, plus higher levels, plus re-clustering whenever documents are added or removed. Deleting one tenant document invalidates cluster summaries that mixed documents, unless trees are per-document.
- Summary nodes do not have single-page provenance, which complicates page-level citations. Each node would need to carry the page set of its leaves.
- RAPTOR is feasible only per-document and offline, and it is probably over-engineering for course scale.
- Sentence-window is cheap but redundant with parent-child-by-page. With 128-token chunks, "child chunk + ±1 neighbor chunk" is effectively sentence-window.

### Gaps
- I did not fetch the LlamaIndex sentence-window/auto-merging docs or the TruLens/DeepLearning.AI evaluation; no verified sentence-window numbers were found.
- I did not find an independent RAPTOR replication with cost numbers in this session.

## 7. Which methods help when a tenant's corpus mixes unrelated-topic documents (e.g., law PDF + math PDF)?

### Takeaway
Methods that inject document identity into each chunk do the disambiguation: contextual chunk headers, contextual BM25, and Anthropic-style context. The strongest measured evidence is that chunks lacking their subject (ConTEB) retrieve terribly without context and recover with it. Parent-child does not disambiguate retrieval itself; it only enriches what the LLM sees.

### Cited Findings
- ConTEB tasks were built so chunks omit the entity or document identity. Plain ModernBERT-Large scored 12.4 (Insurance) and 19.1 (Football) nDCG@10, while Anthropic Contextual reached a 72.4 ConTEB average vs. 52.0 plain. Context can also hurt: CovidQA went 61.7 → 40.0 with late chunking — [arXiv 2505.24782](https://arxiv.org/html/2505.24782v1)
- Anthropic's context prompt explicitly situates a chunk "within the overall document" (e.g., naming the company and period for a financial chunk) — [Anthropic](https://www.anthropic.com/news/contextual-retrieval)
- Contextual BM25 in the DenserAI replication: Recall@20 70.48 → 89.26. This was the largest single jump in their table — [DenserAI](https://denser.ai/blog/compare-open-source-paid-models-anthropic-dataset/)
- dsRAG CCH gave its largest gain (2.6 → 6.3) on the BVP Cloud dataset — [dsRAG README](https://github.com/D-Star-AI/dsRAG)

### Inferences
- For the law + math case, a deterministic header "‹document title› › ‹section/Điều/Chương›" is the minimal fix. Put it in BM25 text and cross-encoder input; it is optional in dense input given 128 tokens. It gives lexical anchors that pull a law query toward law chunks.
- A cheaper complementary trick (no source found) is a document-level routing step. Compare the query to a per-document title or summary embedding and boost chunks from the top documents.
- Late chunking would also inject document context, but it is blocked by the 128-token model.
- **Feasibility ranking for Docite (inference):**
  1. Parent-child by page plus deterministic headers. Zero LLM calls; small schema/metadata change; keeps page citations.
  2. Contextual BM25 only (LLM context on a page window, not the whole doc). Run it optionally and offline, and only when Groq quota allows.
  3. Full Anthropic contextual retrieval.
  4. Late chunking (needs an embedder change, a license check and custom ONNX).
  5. Propositions / RAPTOR (high LLM cost, citation complexity).

### Gaps
- I found no study that specifically measures cross-document topic confusion in multi-document, multi-topic corpora, nor any using Vietnamese legal and math PDFs.
- Groq free-tier limits for Llama 3.3 70B (RPM/TPM/TPD) were not verified this session and are needed to quantify feasibility of per-chunk LLM context.
