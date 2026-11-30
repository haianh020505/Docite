# Baseline chunking strategies for RAG retrieval: empirical benchmark evidence

Scope: fixed-size token chunking vs recursive character / structure-aware splitting vs semantic (embedding-breakpoint / clustering) chunking; effect of chunk size and overlap; interaction with hybrid retrieval + reranking. Compiled 2026-11-12.

Target-system context used for "transfer" notes: multi-tenant PDF RAG, Vietnamese + English, embedder `paraphrase-multilingual-MiniLM-L12-v2` (128-token max sequence, so tokens beyond 128 are truncated before embedding), CPU-only, hybrid dense + BM25 + RRF + cross-encoder rerank, page-level citations, course-scale project.

## Q1. Vectara: "Is Semantic Chunking Worth the Computational Cost?" (Qu, Tu, Bao; arXiv 2410.13070, 16 Oct 2024)

### Takeaway
Semantic chunking won clearly only on **synthetic "stitched" documents with high topic diversity**. On those, the breakpoint chunker beat fixed-size by large margins (NQ F1@5 63.93 vs 43.79). On real, non-stitched documents, fixed-size chunking won document retrieval on all 4 datasets and evidence retrieval on 3 of 5. Answer-generation differences were negligible. The authors recommend fixed-size chunking as the default and say the choice of embedder mattered more than the chunker.

### Cited Findings
- Authors and affiliations: Renyi Qu and Forrest Bao (Vectara) and Ruixuan Tu (UW–Madison). Posted to arXiv 16 Oct 2024. — [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- Chunkers compared:
  - (a) Fixed-size **at sentence granularity**: consecutive sentences grouped into uniform chunks. Tested with 2–10 chunks and 0 or 1 sentence of overlap.
  - (b) Breakpoint semantic: a split is made where the distance between consecutive sentences is large. Thresholds tested were percentile, std-dev, IQR and gradient, plus absolute distance 0.1–0.5 and absolute gradient 0.01–0.2.
  - (c) Clustering semantic: single-linkage agglomerative clustering or DBSCAN over a distance that mixes positional and cosine distance (λ from 0 to 1), with a chunk-size cap. Clusters can be non-contiguous.
  - Sentences were split with spaCy `en_core_web_sm`.
  - Source: [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- Embedders:
  - `stella_en_1.5B_v5`, the best and used for all reported results.
  - `bge-large-en-v1.5`, `all-mpnet-base-v2`.
  - Stella averaged **+7.44% F1** over bge on evidence retrieval (p = 1.59e-5).
  - Source: [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- **Stitched-document construction**:
  - Short documents (mostly under 10–20 sentences) from Miracl, NQ, Scidocs, Scifact, BioASQ and NFCorpus were concatenated into documents of about 100 sentences.
  - A stitched document counts as relevant if any constituent is relevant.
  - The authors themselves note that this creates artificially high topic diversity.
  - 100 random queries per dataset; k ∈ {1,3,5,10}; F1@5 is the primary metric.
  - Source: [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- Document retrieval F1@5 (%), Fixed / Breakpoint / Clustering:
  - Miracl* 69.45 / **81.89** / 67.35
  - NQ* 43.79 / **63.93** / 41.01
  - Scidocs* 16.82 / 17.60 / **19.87**
  - Scifact* 35.27 / **36.27** / 35.70
  - BioASQ* 61.86 / 61.87 / **62.49**
  - NFCorpus* 21.36 / 21.07 / **22.12**
  - HotpotQA **90.59** / 87.37 / 84.79
  - MSMARCO **93.58** / 92.23 / 93.18
  - ConditionalQA **68.11** / 64.44 / 65.94
  - Qasper **90.99** / 89.27 / 90.77
  - (*stitched) Source: [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- Evidence retrieval F1@5 (%), on non-stitched data, Fixed / Breakpoint / Clustering:
  - ExpertQA **47.11** / 47.08 / 46.87
  - DelucionQA 43.05 / 43.24 / **43.36**
  - TechQA **28.98** / 28.49 / 27.96
  - ConditionalQA 18.23 / **19.83** / 19.14
  - Qasper **8.66** / 8.16 / 8.50
  - The authors observe that the top-k chunks often contained the same evidence sentences whatever the method.
  - Source: [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- Answer generation (gpt-4o-mini, top-5 chunks, BERTScore with deberta-xlarge-mnli):
  - Essentially no difference. ConditionalQA was 0.43 (semantic) vs 0.42 (fixed); Qasper was 0.49–0.50 vs 0.49.
  - The other three datasets were identical.
  - Source: [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- Computational cost: the paper gives **no runtime, memory or FLOP measurements**. Its cost claims are qualitative only: semantic chunking requires sentence embeddings plus pairwise distances, and clustering adds further overhead. — [arXiv 2410.13070](https://arxiv.org/html/2410.13070)
- Stated limitations:
  - Context-free sentence embeddings.
  - No ground-truth relevance labels at the chunk level.
  - Stitched data is artificially topic-diverse.
  - RAGBench answers are LLM-generated.
  - Source: [arXiv 2410.13070](https://arxiv.org/html/2410.13070)

### Inferences
- **On mixed-topic tenants**: the stitched experiment mixes unrelated short documents *inside one document*. A tenant whose PDFs cover unrelated topics is a different case, because the PDFs remain separate documents. Fixed-size chunks never cross a file boundary if chunking is done per document (and, in the target system, per page), so the topic-mixing failure that semantic chunking fixed should mostly not occur. The stitched result matters only for *individual* PDFs that change topic abruptly mid-page (e.g., compilations, newsletters, slide decks), and there it supports topic-aware boundaries.
- The gap between semantic and fixed chunking narrowed as document length increased, and fixed-size won on real long documents. Both point to semantic chunking not being worth its added cost (an extra embedding pass at ingest on CPU) for a course-scale system.
- The "fixed-size" chunker in this paper is sentence-aligned: it never cuts mid-sentence. That is closer to a recursive/sentence-aware splitter than to raw token windows, so the evidence supports *sentence-aware fixed-size*, not naive token slicing.

### Gaps
- No measured cost numbers in the paper.
- No multilingual or Vietnamese data.
- No reranker or BM25 in the pipeline, so the results are for dense retrieval only.
- Its final venue was not verified (it is possibly NAACL 2025 Findings); only the arXiv version was checked.

## Q2. Chroma technical report "Evaluating Chunking Strategies for Retrieval" (Smith & Troynikov, 3 Jul 2024)

### Takeaway
Measured with token-level metrics, **RecursiveCharacterTextSplitter at about 200 tokens with no overlap** was consistently strong: recall 88.1%, IoU 6.9%. Overlap reduced IoU and precision without improving recall. The common default of 800 tokens with 400 overlap was among the worst settings. The custom ClusterSemanticChunker (200) had the best precision and IoU (8.0%), and the LLM chunker had the best recall (91.9%). The margins are small compared with the very large standard deviations.

### Cited Findings
- Setup:
  - Five corpora totalling 328,208 tokens with 472 LLM-generated queries: State of the Union (10,444 tokens / 76 queries), Wikitext (26,649 / 144), Chatlogs (7,727 / 56), Finance (166,177 / 97), Pubmed (117,211 / 99).
  - Main embedder: OpenAI `text-embedding-3-large`; secondary: `all-MiniLM-L6-v2`.
  - 5 chunks retrieved per query in the main table.
  - Source: [Chroma research](https://www.trychroma.com/research/evaluating-chunking)
- Metrics:
  - Token-level recall, precision and IoU. IoU is a token-wise Jaccard index that penalizes redundant or overlapping retrieved tokens.
  - Precision_Ω is the precision when every chunk containing relevant tokens is retrieved, i.e., an upper bound on efficiency.
  - Source: [Chroma research](https://www.trychroma.com/research/evaluating-chunking)
- Main results (text-embedding-3-large, k=5). Columns are size (mean actual tokens) / overlap → Recall / Precision / Precision_Ω / IoU:
  - Recursive 800 (~661) / 400 → 85.4±34.9 / 1.5 / 6.7 / 1.5
  - TokenText 800 / 400 → 87.9±31.7 / 1.4 / 4.7 / 1.4
  - Recursive 400 (~312) / 200 → 88.1±31.6 / 3.3 / 13.9 / 3.3
  - TokenText 400 / 200 → 88.6±29.7 / 2.7 / 8.4 / 2.7
  - Recursive 400 (~276) / 0 → 89.5±29.7 / 3.6 / 17.7 / 3.6
  - TokenText 400 / 0 → 89.2±29.2 / 2.7 / 12.5 / 2.7
  - **Recursive 200 (~137) / 0 → 88.1±30.1 / 7.0 / 29.9 / 6.9**
  - TokenText 200 / 0 → 87.0±30.8 / 5.2 / 21.0 / 5.1
  - Kamradt semantic (~660) → 83.6±36.8 / 1.5 / 7.4 / 1.5
  - KamradtModified 300 (~397) → 87.1±31.9 / 2.1 / 10.5 / 2.1
  - ClusterSemantic 400 (~182) → 91.3±25.4 / 4.5 / 20.7 / 4.5
  - **ClusterSemantic 200 (~103) → 87.3±29.8 / 8.0 / 34.0 / 8.0**
  - LLM chunker (GPT-4o, ~240) → **91.9±26.5** / 3.9 / 19.9 / 3.9
  - Source: [Chroma research](https://www.trychroma.com/research/evaluating-chunking)
- With the secondary embedder `all-MiniLM-L6-v2`:
  - TokenText 250/125 had the highest recall (82.4±36.2), falling to 77.1±39.3 with zero overlap.
  - ClusterSemantic 200 had the best precision, Precision_Ω and IoU (7.2 / 33.6 / 7.2).
  - Source: [Chroma research](https://www.trychroma.com/research/evaluating-chunking)
- Conclusions stated or reported by Chroma:
  - Chunking choice causes up to about 9% recall difference.
  - Reducing overlap improves IoU.
  - 200-token chunks raise precision and IoU with roughly flat recall.
  - The OpenAI-style default of 800/400 performs poorly.
  - Recursive 200/0 is consistently strong. Chroma modified the splitter's separators to avoid very short chunks.
  - Source: [Chroma research](https://www.trychroma.com/research/evaluating-chunking)
- Limitations: small dataset, LLM-generated queries with a uniform style, and **chunking time not measured**. — [Chroma research](https://www.trychroma.com/research/evaluating-chunking)

### Inferences
- **The most directly transferable result for the target system.** Recursive about 200 / 0 produces chunks averaging **about 137 tokens**, and ClusterSemantic 200 produces about 103. Both are close to the 128-token limit of `paraphrase-multilingual-MiniLM-L12-v2`. Larger chunks (400, 800) would be truncated at 128 tokens for dense embedding, so their tails would be invisible to dense search and reachable only through BM25.
- The one reversal is that with MiniLM-L6, overlap *helped* recall (82.4 with 125-token overlap vs 77.1 with none). With small encoders and small chunks, a modest overlap may protect recall when an answer straddles a boundary. The evidence on overlap is therefore mixed and depends on the embedder.
- Recall differences between the good configurations (87–92%) are well inside about ±30 standard deviations. They are directional, not statistically established.
- The semantic chunkers' wins come from Chroma's own custom ClusterSemanticChunker, which is vendor-authored and unreplicated. The widely used Kamradt semantic chunker was the *worst* on recall (83.6%).

### Gaps
- No reranker or BM25 in the evaluation.
- No multilingual corpora.
- No chunking cost or time measured.
- No independent replication found.

## Q3. NVIDIA: "Finding the Best Chunking Strategy for Accurate AI Responses" (Steve Han, NVIDIA Technical Blog, 18 Jun 2025)

### Takeaway
Page-level chunking had the best and most consistent average answer accuracy: 0.648 (std 0.107) vs 0.603–0.645 for token-based sizes. 128-token chunks were the worst on several datasets. Medium sizes (512–1,024 tokens) were the best of the token options. This is a **vendor blog with LLM-judge metrics, a reranker present, and partly unreported per-strategy numbers**.

### Cited Findings
- Datasets:
  - DigitalCorpora767: 767 PDFs, 991 human-annotated questions.
  - Earnings: internal, 512 PDFs, 600+ questions.
  - FinanceBench.
  - KG-RAG (Docugami).
  - RAGBattlePacket.
  - Source: [NVIDIA blog](https://developer.nvidia.com/blog/finding-the-best-chunking-strategy-for-accurate-ai-responses/)
- Strategies tested: token-based chunks of 128, 256, 512, 1,024 and 2,048 tokens; page-level; and section-level (via nemoretriever-parse). — [NVIDIA blog](https://developer.nvidia.com/blog/finding-the-best-chunking-strategy-for-accurate-ai-responses/)
- Overlap: 10%, 15% and 20% were tested. 15% was best on FinanceBench at 1,024 tokens. The authors note it was not a full grid search. — [NVIDIA blog](https://developer.nvidia.com/blog/finding-the-best-chunking-strategy-for-accurate-ai-responses/)
- Pipeline and metric:
  - Embedder `llama-3.2-nv-embedqa-1b-v2`, **reranker `llama-3.2-nv-rerankqa-1b-v2`**, generator Nemotron-70B, top-k 10.
  - Metric: RAGAS NV Answer Accuracy, averaged over Mixtral-8x22B and Llama-3.1-70B judges.
  - Source: [NVIDIA blog](https://developer.nvidia.com/blog/finding-the-best-chunking-strategy-for-accurate-ai-responses/)
- Numbers:
  - Overall: page-level avg 0.648 (std 0.107); token-based range 0.603–0.645.
  - KG-RAG: page-level 0.520; 128 tokens 0.421 (the worst).
  - FinanceBench: 1,024 tokens 0.579 (best); page-level 0.566; 2,048 tokens 0.506.
  - RAGBattlePacket: 1,024 tokens 0.804 (best); page-level 0.790; 128 tokens 0.749; 2,048 tokens 0.749.
  - Earnings: 512 tokens 0.681 (best); 1,024 tokens 0.663; 2,048 tokens 0.651.
  - Source: [NVIDIA blog](https://developer.nvidia.com/blog/finding-the-best-chunking-strategy-for-accurate-ai-responses/)
- Guidance from the blog:
  - Factoid queries favour 256–512 tokens; analytical queries favour 1,024 or page-level.
  - Very small (128) and very large (2,048) chunks generally underperform.
  - Page-level beat section-level on most datasets; section-level was slightly better only on FinanceBench.
  - Source: [NVIDIA blog](https://developer.nvidia.com/blog/finding-the-best-chunking-strategy-for-accurate-ai-responses/)

### Inferences
- NVIDIA's page-level win relies on a 1B embedder with a long context, plus a 1B reranker. With a 128-token embedder, a whole page cannot be embedded densely without truncation, so the page-level result does not transfer directly to dense retrieval.
- It does support the target system's **page-level citation** design. A practical hybrid is to retrieve small (about 100–128 token), page-bounded chunks and then cite or expand to the page.
- 128-token chunks being worst in this LLM-judged answer-accuracy setting conflicts with Chroma's finding that small chunks are best for precision and IoU. The two use different metrics: final answer accuracy with top-10, vs token-level retrieval efficiency. Small chunks may hurt answer quality when the generator receives too little context. Context expansion at generation time (neighbour chunks or the whole page) is a common mitigation, though this survey did not directly benchmark it.

### Gaps
- Per-strategy numbers for DigitalCorpora767, section-level averages and 256-token results are shown only in charts that were not readable from the page text.
- No significance tests.
- Not peer-reviewed.

## Q4. Other studies: element-based (FinanceBench), LlamaIndex, chunk-size multi-dataset, Reconstructing Context, 2025–2026 papers, overlap

### Takeaway
Across independent studies, **the optimal chunk size depends on the dataset and the embedder**:
- Fact or entity questions peak at 64–256 tokens.
- Dispersed or long answers peak at 512–1,024 tokens.
- 128-token chunks frequently underperform in answer-level metrics.

Overlap is mostly neutral to negative in controlled grids. Structure-aware chunking (by element, paragraph or page) usually beats naive fixed windows. Semantic or LLM chunkers give small or inconsistent gains at large cost. Recursive or sentence-aware fixed-size chunking is repeatedly found to be a strong, cheap baseline.

### Cited Findings
**Financial Report Chunking (Jimeno Yepes et al., arXiv 2402.05131, Feb–Mar 2024)**
- Setup:
  - FinanceBench, reduced to 141 questions over 80 documents (about 11,787 pages).
  - Embedder `multi-qa-mpnet-base-dot-v1`, Weaviate, top-10, GPT-4 generator, **no reranker**.
  - Source: [arXiv 2402.05131v3](https://arxiv.org/html/2402.05131v3)
- Page-level retrieval accuracy:
  - Base 128: 72.34% (64,058 chunks)
  - Base 256: 73.05% (32,051)
  - Base 512: 68.09% (16,046)
  - Base Aggregation: 83.69% (112,155)
  - Element-based Chipper, Prefix & Table Description: 67.38% (20,843)
  - Chipper Aggregation: **84.40%** (62,529)
  - Source: [arXiv 2402.05131v3](https://arxiv.org/html/2402.05131v3)
- Q&A accuracy, manual evaluation:
  - Base 128: 35.46%
  - Base 256: 36.88%
  - Base 512: 48.23%
  - Keywords Chipper: **53.19%**
  - Summary Chipper: 51.77%
  - Prefix & Table Description Chipper: 53.19%
  - "No answer" rate: 35.46% for Base 128 vs 24.82% for Base 512.
  - Source: [arXiv 2402.05131v3](https://arxiv.org/html/2402.05131v3)
- Caveats noted from the paper: aggregated-index Q&A was not run (it exceeded GPT-4's token limit), and some numbers in the text are inconsistent with the tables. — [arXiv 2402.05131v3](https://arxiv.org/html/2402.05131v3)

**LlamaIndex chunk-size evaluation (Ravi Theja, blog, 5 Oct 2023)**
- Setup and results:
  - Uber 2021 10-K, first 20 pages.
  - Sizes 128 / 256 / 512 / 1,024 / 2,048; GPT-3.5 generation, GPT-4 faithfulness and relevancy evaluators.
  - Faithfulness and relevancy both peak at 1,024. Exact values are in an image and were not extractable.
  - Overlap not stated.
  - This is a vendor blog with a single document.
  - Source: [LlamaIndex blog](https://www.llamaindex.ai/blog/evaluating-the-ideal-chunk-size-for-a-rag-system-using-llamaindex-6207e5d3fec5)

**Rethinking Chunk Size for Long-Document Retrieval (Bhat et al., arXiv 2505.21700, May 2025)**
- Setup: fixed-size TokenTextSplitter, **no overlap**, sizes 64 / 128 / 256 / 512 / 1,024; embedders Stella-1.5B and Snowflake-arctic-embed-l-v2.0; metric Recall@k. — [arXiv 2505.21700](https://arxiv.org/html/2505.21700)
- Recall@1, Stella (Snowflake):
  - SQuAD* (stitched): 64 → 0.642 (0.609); 128 → 0.616; 256 → 0.566; 1,024 → 0.386. Small chunks are best here.
  - TechQA*: 64 → 0.049; 128 → 0.165; 256 → 0.400; 512 → 0.614; 1,024 → 0.619 (Snowflake 0.715).
  - NQ: 128 → 0.222; 512 → 0.385; 1,024 → 0.349 (Snowflake 0.477).
  - NarrativeQA: R@1 rises monotonically from 0.042 (64) to 0.107 (1,024).
  - COVID-QA* (Stella): 64 → 0.521 is best.
  - Source: [arXiv 2505.21700](https://arxiv.org/html/2505.21700)
- Conclusions: chunks of 64–128 tokens suit concise fact-based answers, and 512–1,024 suit answers that need broader context. Embedders have different "chunking sensitivities": Stella benefits from larger chunks, while Snowflake is stronger with small ones. — [arXiv 2505.21700](https://arxiv.org/abs/2505.21700)

**Reconstructing Context (Merola & Singh, arXiv 2504.19754, Apr 2025; ECIR 2025 KEIR workshop)**
- Fixed-size baseline of **512 characters**; NFCorpus and MS MARCO; embedders Jina-V3, Jina-ColBERT-V2, Stella-V5, BGE-M3. — [arXiv 2504.19754](https://arxiv.org/html/2504.19754)
- Late chunking vs fixed ("early") chunking was inconsistent:
  - Stella NFCorpus nDCG@5: 0.443 (early) vs 0.445 (late).
  - BGE-M3: 0.246 (early) vs 0.070 (late).
  - MS MARCO with Stella: 0.630 (early) vs 0.503 (late).
  - Source: [arXiv 2504.19754](https://arxiv.org/html/2504.19754)
- Contextual retrieval (an LLM-written context prepended to each chunk) gave the best NFCorpus result: 0.317 nDCG@5 vs 0.309 for late chunking, with Jina-V3. It needed about 20 GB VRAM. The sample was small (about 300 documents, 50 queries). — [arXiv 2504.19754](https://arxiv.org/html/2504.19754)

**A Systematic Investigation of Document Chunking Strategies and Embedding Sensitivity (Shaukat, Adnan, Kuhn; arXiv 2603.06976, 7 Mar 2026)**
- Setup:
  - 36 chunking strategies × 6 UltraDomain domains × 5 embedders: bge-m3, all-MiniLM-L6-v2 and three Model2Vec models.
  - Qdrant top-5; Mixtral-8x22B judge; primary metric nDCG@5.
  - Source: [arXiv 2603.06976](https://arxiv.org/html/2603.06976)
- Best methods: Paragraph Group Chunking at mean nDCG@5 ≈ 0.459 (Precision@1 ≈ 24%, Hit@5 ≈ 59%); Dynamic Token Size Chunking (50–200 tokens) at 0.441; LLM boundary detection at 0.415. — [arXiv 2603.06976](https://arxiv.org/html/2603.06976)
- Fixed Character Chunking (100 characters, overlap 10) scored 0.244, with Precision@1 of about 2–3%. — [arXiv 2603.06976](https://arxiv.org/html/2603.06976)
- Cost: Paragraph Group Chunking takes 6.26 s and 873 MB RAM; a topic-based method took 133.79 s and 2.85 GB. Query latency was under 7 ms for all methods. — [arXiv 2603.06976](https://arxiv.org/html/2603.06976)
- Stated conclusions:
  - No universal winner; the best method depends on the domain.
  - Very fine and very coarse chunks both perform poorly.
  - Better chunking and larger embedders are complementary.
  - Source: [arXiv 2603.06976](https://arxiv.org/html/2603.06976)
- Caveat: the "fixed" baselines here are tiny (100 characters, or 50 tokens), so the 10× Precision@1 claim is against a weak strawman. The study gives no separate number for recursive splitting and has no isolated overlap ablation. — [arXiv 2603.06976](https://arxiv.org/html/2603.06976)

**Chunking Methods on RAG: Effectiveness vs Computational Cost (Śmigielski et al., Wrocław; arXiv 2606.00881, 30 May 2026)**
- Setup: 11 datasets including "merged" stress-test versions in which a whole dataset is concatenated into one document; retriever bge-m3, reranker bge-reranker-v2-m3, judge GPT-OSS-20B. — [arXiv 2606.00881](https://arxiv.org/html/2606.00881v1)
- Averages, Fixed-size (512 tokens / 50 overlap) vs Recursive Semantic:
  - Accuracy@5: 87.71 vs **89.36**.
  - Recall@10: 44.75 vs 53.81.
  - Judge score: 3.76 vs 3.86.
  - Chunking time: **under 1 s vs 4.90 min**.
  - Source: [arXiv 2606.00881](https://arxiv.org/html/2606.00881v1)
- Other chunkers:
  - LumberChunker (LLM-based): best Recall@10 (78.16) and judge score (4.35), but 8.37 h of chunking and many failed runs.
  - Dense X: 15.05 h and the worst Accuracy@5 (69.10).
  - Source: [arXiv 2606.00881](https://arxiv.org/html/2606.00881v1)
- Merged (mixed-content) vs original, Accuracy@5 / Recall@10:
  - TriviaQA, Fixed: 87.30 → 89.80 / 64.90 → 34.18.
  - TriviaQA, Recursive Semantic: 91.80 → 93.20 / 78.66 → 40.52.
  - PoQuAD, Fixed: 96.39 → 94.67 / 96.26 → 82.81.
  - PoQuAD, Recursive Semantic: 97.68 → 93.11 / 98.31 → 82.85.
  - Merging hurts Recall@10 for every method, and semantic chunking does **not** keep its advantage on merged PoQuAD.
  - Source: [arXiv 2606.00881](https://arxiv.org/html/2606.00881v1)
- The authors call fixed-size "a solid, competitive baseline". In their data, more expensive methods did not give consistent gains, and more chunks did not consistently improve results. — [arXiv 2606.00881](https://arxiv.org/html/2606.00881v1)

**Chunk Twice, Embed Once (Amiri & Bocklitz; arXiv 2506.17277, v2 dated Sep 2026; chemistry)**
- Grid:
  - Five chunkers: fixed-token, recursive-token, semantic-fixed, semantic-recursive, hierarchical-section.
  - Sizes of 128–512 tokens; overlaps of 0 / 16 / 32 / 48 / 64 tokens.
  - 13 embedders, 1,820 configurations, on ChemQuests (952 QA pairs).
  - Source: [arXiv 2506.17277](https://arxiv.org/html/2506.17277)
- **Overlap is "generally neutral to negative"**: mean Geom@10 decreases as overlap rises for most sizes, with small local optima at 16–32 tokens. — [arXiv 2506.17277](https://arxiv.org/html/2506.17277)
- **128-token chunks underperform across most overlap settings**. Performance rises toward 384–512 tokens and then levels off. The top 1% of configurations all use e5-large-v2 with 384–512 tokens and overlap of at most 32. — [arXiv 2506.17277](https://arxiv.org/html/2506.17277)
- Embedder differences outweighed chunker differences, and semantic chunking was slower to segment. Exact runtimes were not extracted. — [arXiv 2506.17277](https://arxiv.org/html/2506.17277)

**Additional 2026 papers seen only in search snippets (not verified)**
- arXiv 2601.05265 (Cross-Document Topic-Aligned Chunking, Jan 2026) reportedly shows fixed 512/50 as lowest and semantic as highest on its own metrics. — [arXiv 2601.05265](https://www.arxiv.org/pdf/2601.05265)
- arXiv 2607.23507 reportedly calls recursive chunking the practical default. — [arXiv 2607.23507](https://arxiv.org/pdf/2607.23507)
- Neither was fetched; treat both as unverified.

**Vendor blogs (unverified, flagged)**
- Blogs cite a "FloTorch 2026" benchmark: recursive 512 at 69% vs fixed-size at 67% (premai) or 58% (denser), and semantic at 54%.
- The two blogs disagree on the fixed-size number, and the primary report was not located.
- Sources: [premai.io](https://www.premai.io/blog/rag-chunking-strategies-the-2026-benchmark-guide/); [denser.ai](https://denser.ai/blog/rag-chunking-strategies/)

### Inferences
- **Converging evidence (5+ independent sources):**
  - The chunk-size optimum depends on the data and the embedder.
  - Large overlap rarely helps: Chroma IoU, Chunk Twice Embed Once, and NVIDIA (only a modest 15% at 1,024).
  - Structure-aware boundaries (element, paragraph or page) beat naive windows.
  - The embedder matters at least as much as the chunker: Vectara, Chunk Twice Embed Once, and arXiv 2603.06976.
- **For the about 100–256-token regime the target system is forced into by its 128-token embedder:**
  - Positive evidence:
    - Chroma Recursive 200/0 (about 137 actual tokens) has the best IoU among heuristics.
    - Rethinking Chunk Size: 64–128 tokens is best for fact or entity questions.
    - FinanceBench: Base 128 and 256 have *higher page-retrieval accuracy* (72–73%) than Base 512 (68%).
  - Negative evidence:
    - 128-token chunks produce worse *answers* (NVIDIA; FinanceBench Q&A 35% vs 48% for 512).
    - 128 underperforms in chemistry retrieval.
    - Long or dispersed-answer datasets need 512+.
  - The consistent pattern is that **small chunks are good for locating the page and weak as generator context**. This supports a design of retrieving small chunks, citing the page, and passing the page or neighbouring chunks to the LLM, which fits page-level citations.
- **For multi-tenant mixed topics:** both "concatenated" stress tests (Vectara stitched; Wrocław merged) model topic mixing *inside one document*. In Docite each PDF and page is chunked separately, so the advantage semantic chunkers show in these tests mostly does not apply. In the Wrocław merged test, semantic chunking's advantage disappeared on PoQuAD anyway.
- **Vietnamese:** none of these studies includes Vietnamese. A "token" in these studies is the embedder's subword token. With an XLM-R-family tokenizer, the 128-token limit in `paraphrase-multilingual-MiniLM-L12-v2` will cover a different number of Vietnamese syllables than English words. This is an inference not measured here, so chunk length should be set in *embedder tokens*, not characters or words.

### Gaps
- No primary study isolates overlap across multiple embedders with significance tests.
- No chunking benchmark on Vietnamese was found. The closest work is a Vietnamese retrieval-methods benchmark, [EACL 2026 Findings, Nguyen & Quan](https://preview.aclanthology.org/credits/2026.findings-eacl.110), which is not about chunking and was not fetched.
- Numbers for LlamaIndex's chunk-size study and NVIDIA's per-strategy charts were not extractable.
- Recursive Semantic's configuration is unspecified in arXiv 2606.00881.

## Q5. Interaction with hybrid retrieval (BM25 + dense) and cross-encoder reranking

### Takeaway
No controlled study found here crosses chunker × reranker × hybrid in a factorial design. The limited evidence suggests two things:
1. Hybrid + rerank helps across chunkers, but not always for every configuration. In Reconstructing Context, hybrid+rerank *lowered* scores for uncontextualized chunks with Jina-V3.
2. A reranker does not make chunking irrelevant. One vendor blog reports that chunk-method differences *appear* mainly once a reranker is added.

Treat the hypothesis that a reranker reduces the importance of chunking as **unproven**.

### Cited Findings
- Reconstructing Context, NFCorpus subset, nDCG@5, plain dense retrieval (TR) vs RFR (dense + BM25 sparse with weights 1 / 0.25 + Jina Reranker V2 cross-encoder):
  - Jina-V3, fixed uncontextualized: 0.303 (TR) → 0.289 (RFR), worse.
  - Jina-V3, fixed contextualized: 0.312 (TR) → 0.317 (RFR).
  - Jina-ColBERT-V2: 0.206 (uncontextualized, TR) → 0.288 (contextualized, RFR).
  - BGE-M3: 0.017 → 0.040.
  - The authors call reranking "crucial" for consistent gains.
  - Source: [arXiv 2504.19754](https://arxiv.org/html/2504.19754)
- NVIDIA's chunking benchmark ran *with* a 1B reranker at top-k 10 and still found spreads by chunk size, e.g., KG-RAG 0.421 (128 tokens) vs 0.520 (page-level). The reranker did not equalize chunk sizes. — [NVIDIA blog](https://developer.nvidia.com/blog/finding-the-best-chunking-strategy-for-accurate-ai-responses/)
- arXiv 2606.00881 ran with bge-reranker-v2-m3 and still found Recall@10 spreads between chunkers, e.g., 44.75 (fixed) vs 53.81 (Recursive Semantic). Whether the reported metrics were computed after reranking is unclear. — [arXiv 2606.00881](https://arxiv.org/html/2606.00881v1)
- Superlinked's evaluation (vendor blog, seen via search snippet, not fetched in full) reportedly found that without the reranker the chunking methods were comparable, apart from SemanticSplitter, and that differences emerged with reranking. Its best setup was ColBERT v2 with SentenceSplitter. — [Superlinked](https://superlinked.com/vectorhub/an-evaluation-of-rag-retrieval-chunking-methods)
- An unreviewed Hugging Face demo claims chunk size dominates recall (about 18× the effect of chunking method) and that only fine-tuning the cross-encoder shifted the optimal size. — [HF demo](https://sfczaa-rag-chunking-ablation-demo.hf.space/) (unverified)

### Inferences
- In the target pipeline, the cross-encoder reranks only what dense + BM25 + RRF surface, so chunking still sets the first-stage recall ceiling.
  - BM25 is not limited by the 128-token encoder window, so it can recover text past the dense truncation point when chunks exceed 128 tokens.
  - Cross-encoders commonly have a 512-token window (per the IR survey snippet, [arXiv 2502.14822](https://arxiv.org/pdf/2502.14822); not independently verified here). They can therefore score chunks of about 128–256 tokens in full.
  - A plausible configuration for chunks of about 128–256 tokens is: dense embedding sees roughly the first 128 tokens, BM25 and the cross-encoder see the full chunk. This is an inference, not benchmarked.
- The relevance-threshold guardrail depends on cross-encoder scores, and the effect of chunk length on that calibration was not studied in any source found. This is a project-specific risk that needs a local evaluation.

### Gaps
- No primary factorial study of chunker × hybrid × reranker.
- No study using a 128-token multilingual MiniLM.
- Superlinked numbers and the HF demo were not verified from full text.
