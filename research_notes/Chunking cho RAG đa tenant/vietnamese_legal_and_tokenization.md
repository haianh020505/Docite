# Vietnamese-specific chunking and retrieval: legal structure, tokenization, BM25, embedding models

Scope note: the target is a CPU-only multi-tenant PDF RAG (FastEmbed + ChromaDB, rank_bm25 over PostgreSQL chunk text, cross-encoder reranker, page-level citations). It currently uses `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` with 105-word whitespace chunks per page (`ai/src/docite_ai/config.py` `chunk_size_tokens = 105`; `ai/src/docite_ai/pipeline.py` `text.split()`, no Unicode normalization). Items marked **[local measurement]** were run in this research session with the exact tokenizer file FastEmbed downloads for this model (`Qdrant/paraphrase-multilingual-MiniLM-L12-v2-onnx-Q`, fastembed 0.9.1 installed in `apps/api/.venv`). They use small samples and have not been replicated elsewhere.

## 1. Vietnamese legal document structure and the retrieval unit in Vietnamese legal IR

### Takeaway
By law, Vietnamese legal normative documents are structured as Phần > Chương > Mục > Tiểu mục > Điều > Khoản > Điểm, and every Phần, Chương, Mục, Tiểu mục and Điều must have a title. Every Vietnamese legal retrieval benchmark found (Zalo 2021, ALQAC, VLSP 2025 DRiLL) uses **the article (Điều) as the retrieval and grading unit**. Articles vary widely in length: in the Zalo-derived corpus about 71% exceed 100 syllables and about 33% exceed 256 syllables. Most articles therefore do not fit in a single 128-token MiniLM window.

### Cited Findings
**Hierarchy (official)**
- Luật Ban hành văn bản quy phạm pháp luật số 64/2025/QH15 (passed 19/02/2025), Điều 7 khoản 2: "Văn bản quy phạm pháp luật có thể được bố cục theo phần, chương, mục, tiểu mục, điều, khoản, điểm; … phần, chương, mục, tiểu mục, điều phải có tên." — [caselaw.vn full text of Luật 64/2025/QH15](https://caselaw.vn/van-ban-phap-luat/411453-luat-ban-hanh-van-ban-quy-pham-phap-luat-so-64-2025-qh15-ngay-19-02-2025-cua-quoc-hoi)
- Luật 64/2025 has 9 chương and 72 điều and took effect 01/4/2025. It was later amended by Luật 87/2025/QH15. Nghị định 187/2025/NĐ-CP is an implementing decree. — [search summary of pbgdpl.cantho.gov.vn / luatvietnam.vn](https://pbgdpl.cantho.gov.vn/nhung-diem-moi-cua-luat-ban-hanh-van-ban-quy-pham-phap-luat-2025); [Nghị định 187/2025](https://luatvietnam.vn/hanh-chinh/nghi-dinh-187-2025-nd-cp-405615-d1.html) (secondary sources; only read through search snippets)
- Nghị định 30/2020/NĐ-CP (05/3/2020, still in force) governs the format of **administrative** documents (văn bản hành chính), not laws. Its Phụ lục I gives typography (font style and size) for the phần/chương/mục/tiểu mục/điều/khoản/điểm levels. When citing, Phần/Chương/Mục/Tiểu mục/Điều are capitalised and "điểm, khoản" are not. — [caselaw.vn Nghị định 30/2020](https://caselaw.vn/van-ban-phap-luat/351088-nghi-dinh-so-30-2020-nd-cp-ngay-05-03-2020-cua-chinh-phu-ve-cong-tac-van-thu); [thuviennhadat layout diagram](https://thuviennhadat.vn/phap-luat/so-do-bo-tri-cac-thanh-phan-the-thuc-van-ban-hc-ap-dung-tu-0532020-640632.html); [lsvn.vn on capitalisation](https://lsvn.vn/nhung-diem-moi-ve-quy-tac-viet-hoa-bat-buoc-trong-van-ban-hanh-chinh-a52274.html) (secondary sources; Phụ lục I was not read verbatim)
- Surface markers seen in real text: "Điều 7. <tên điều>", Khoản numbered "1.", "2.", and Điểm lettered "a)", "b)". Sample: Điều 3 of Luật 64/2025 has numbered khoản 1–6 under one titled Điều — [caselaw.vn](https://caselaw.vn/van-ban-phap-luat/411453-luat-ban-hanh-van-ban-quy-pham-phap-luat-so-64-2025-qh15-ngay-19-02-2025-cua-quoc-hoi)

**Article (Điều) length distribution: the main available number**
- Pham, Nguyen & Do, "Multi-stage Information Retrieval for Vietnamese Legal Texts" (arXiv 2209.14494v2, Nov 2022). Data: a cleaned legal corpus from the Zalo-2021 lineage (Kien et al.) of **8,436 documents / 114,177 articles**. Title and text of each article are concatenated. Only **1,709 articles (~1.5%)** appear in the QA set, and ~95% of questions have 1–3 relevant articles. — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494)
  - Article length **by syllables** (Table 1): <100: 28.86%; 101–256: 38.47%; 257–512: 20.84%; 513+: 11.83%.
  - Article length **by VnCoreNLP words** (Table 2): <100: 38.33%; 101–256: 37.48%; 257–512: 16.33%; 513+: 7.86%.
  - Caveat: the row counts in the tables (32,950+43,923+23,799+9,483 = 110,155) do not add up to the stated 114,177 articles. The percentages are internally consistent.
  - The authors chose the 256 and 512 cut-offs because those are the PhoBERT and ViBERT max lengths.
- VLSP 2025 DRiLL corpus: "Legal articles vary substantially in length, ranging from short provisions to long multi-clause documents with thousands of tokens". After LLM title/summary reconstruction, "many articles remain very long (often more than 10,000 tokens)". The paper gives no distribution and no tokenizer, so this is a qualitative claim. — [Le et al., VLSP 2025 (ACL Anthology 2025.vlsp-1.18)](https://aclanthology.org/2025.vlsp-1.18.pdf)

**How benchmarks define the retrieval unit**
- Zalo AI 2021 Legal Text Retrieval and the derived corpus: the task is "answering legal queries at the article level… retrieve all the relevant articles". The metrics are macro F2 and Recall@20 over articles. — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494)
- ALQAC (KSE associated event; 2021 first edition, 2024 = 4th): Task 1 returns "statute articles" relevant to a question, scored by precision/recall with **macro-F2 as the principal measure**. ALQAC 2025 changed scoring to accuracy and banned externally annotated legal QA/entailment datasets. — [ALQAC 2024](https://sites.google.com/view/alqac-2024); [ALQAC 2025](https://sites.google.com/view/ALQAC-2025) (read only through search snippets)
- VLSP 2025 DRiLL: "Each article in the corpus is assigned a unique identifier and serves as a candidate unit for retrieval". The metrics are Precision, Recall and **F2-Macro** (primary). The public test has 10,000 queries; queries are ~4–73 tokens, averaging ~20. Closed LLMs were banned, and only public models/corpora released before 1 Jan 2025 were allowed. — [VLSP 2025 paper](https://aclanthology.org/2025.vlsp-1.18.pdf)
- bkai `vietnamese-bi-encoder` training and evaluation also use Zalo 2021 article-level pairs. — [HF model card](https://huggingface.co/bkai-foundation-models/vietnamese-bi-encoder)

**Chunking evidence in Vietnamese legal retrieval (with numbers)**
- VLSP 2025 DRiLL, FPT IS team (2nd place, private F2-Macro 0.6966, P 0.6222, R 0.7181; 1st place edmmm 0.7261):
  - Hierarchical chunking: the article title is the root and clauses/bullet points are the leaves. Leaves become chunks, enriched with root-to-leaf path metadata. Leaves over 4,000 tokens are split into 2,048-token windows with 1,024 overlap.
  - Pipeline: embedded with BGE-M3, top-50 retrieved, reranked by bge-reranker-v2-m3 with a 0.7 threshold, then deduplicated **by article ID** (the answer is still graded at article level).
  - Ablation on the public leaderboard: augmentation + hierarchical chunking gave **F2 0.7426 (P 0.7981, R 0.7981)**, against **F2 0.4847 (P 0.4341, R 0.4992)** without. — [ACL Anthology 2025.vlsp-1.18](https://aclanthology.org/2025.vlsp-1.18.pdf)
  - Caveat: the ablation changes LLM augmentation and chunking together, so the chunking effect is not isolated. The chunk sizes are far above anything relevant to a 128/512-token model. It is a single team's report.
- Pham et al. 2022 did not chunk. They embedded whole articles truncated at the model limit (PhoBERT 256, ViBERT 512). The earlier "Birch (256 first words)" baseline scored Recall@20 0.763, against 0.783 for Birch (title only). — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494)
- Open-source Vietnamese legal RAG repos (blog/repo-level, unreplicated, no metrics):
  - Split at Điều, and split into Khoản only when the Điều exceeds ~1,400 characters — [QuanHoang05/vietnam-legal-rag](https://github.com/QuanHoang05/vietnam-legal-rag)
  - Split at article/clause/point with a paragraph/sentence fallback for oversized pieces, prepending a header with document number, issuer, title and chapter, and repeating the Điều heading on continuation chunks — [monster1909/vietnamese-legal-retrieval](https://github.com/monster1909/vietnamese-legal-retrieval)
  - Keep a Chương/Mục/Điều/Khoản/Điểm breadcrumb per chunk — [Hatsu-Phat/vietnamese-legal-agentic-rag](https://github.com/Hatsu-Phat/vietnamese-legal-agentic-rag)
- Other datasets and papers in the area:
  - VLQA (arXiv 2507.19995), cited as "the first comprehensive, large, and high-quality Vietnamese dataset for legal question answering" — [reference list of VLSP 2025 paper](https://aclanthology.org/2025.vlsp-1.18.pdf)
  - SoICT Hackathon 2024 Legal Document Retrieval: a bi-encoder plus cross-encoder with semi-hard negatives reached the top 3 — [arXiv 2507.14619](https://arxiv.org/abs/2507.14619)
  - "Benchmarking Vietnamese Legal Knowledge of LLMs" (arXiv 2512.14554) is an LLM benchmark, not chunking work — [arXiv 2512.14554](https://arxiv.org/pdf/2512.14554)

### Inferences
- Combining Pham et al.'s syllable distribution with the measured ~1.14 XLM-R tokens per syllable (Section 2):
  - Articles under 100 syllables (~114 tokens) are only ~29% of the corpus, so **~71% of Điều exceed a 128-token MiniLM window**.
  - ~33% exceed ~290 tokens: beyond even PhoBERT/bkai's 256.
  - ~12% exceed ~585 tokens: beyond e5's 512.
  - Under the current 105-word page window, a typical Điều is split across 2–5 chunks, and those cuts are not aligned to Khoản boundaries.
- The field's practice is "retrieve small (Khoản/Điểm or windows), answer/cite big (Điều)": chunks carry an article ID and breadcrumb, and results are deduplicated or grouped by Điều. This maps directly onto Docite's need for page citations if each chunk also stores page number(s).
- Structural regexes are cheap and reliable for official legal text: `^Phần thứ`, `^Chương [IVXLC]+`, `^Mục \d+`, `^Điều \d+\.`, `^\d+\.` (khoản), `^[a-zđ]\)` (điểm). Khoản and Điểm patterns also match ordinary numbered lists, so they should be applied only inside a detected Điều.
- A breadcrumb prefix such as "Luật 64/2025/QH15 > Chương II > Điều 7" costs roughly 15–25 XLM-R tokens. With a 126-token content budget that is 12–20% of the window, a real cost if the system stays on MiniLM. With a 512-token model it is negligible.

### Gaps
- Exact Zalo 2021 dataset statistics conflict between sources found through search: 3,196 questions / 61,425 articles in one, and 2,556 train / 640 eval / 61,060 corpus in another (`arxiv.org/pdf/2211.02200`, `aclanthology 2025.naacl-short.12`; neither read in full). The official challenge page was not retrieved.
- No source gives the length of a Khoản, or of an Điều in XLM-R tokens, measured directly. The token estimates above are inferred.
- The official formatting decree for **legal normative** documents (successor to Nghị định 34/2016; Nghị định 78/2025/NĐ-CP appeared in results) was not read. Nghị định 30/2020 applies to administrative documents only.
- No 2024–2026 paper was found that ablates chunk size (e.g., 128 vs 256 vs 512 tokens, or Điều vs Khoản units) on Vietnamese legal retrieval in isolation.

## 2. Token inflation: Vietnamese in the XLM-R / multilingual-MiniLM SentencePiece tokenizer

### Takeaway
With properly composed (NFC) Vietnamese, the XLM-R 250k SentencePiece vocabulary is efficient: **~1.10–1.16 tokens per whitespace syllable**. That is lower than English, at ~1.29–1.49 tokens per word. About **110 Vietnamese syllables fit in the 126 content tokens** (128 minus `<s>` and `</s>`). The current 105-word chunk therefore **fits for clean NFC Vietnamese (105 words → 123 tokens), but not for English legal text (~84 words fit) or for decomposed (NFD) or diacritic-less Vietnamese (~81–84 words fit)**. In those cases 20–25% of each chunk is silently truncated.

### Cited Findings
**Model configuration**
- The FastEmbed copy of the model ships `tokenizer.json` with `truncation.max_length = 128` (strategy LongestFirst, right side). `tokenizer_config.json` has `max_length: 128` and `model_max_length: 512`. The config is a 12-layer BERT, hidden 384, `max_position_embeddings: 512`, `vocab_size: 250037`. — [local measurement] files from [Qdrant/paraphrase-multilingual-MiniLM-L12-v2-onnx-Q](https://huggingface.co/Qdrant/paraphrase-multilingual-MiniLM-L12-v2-onnx-Q)
- FastEmbed's own registry entry says "Multilingual (~50 languages), **128 input tokens truncation**", 384-dim, 0.22 GB, Apache-2.0. — [local measurement] `TextEmbedding.list_supported_models()` in fastembed 0.9.1; also listed at [FastEmbed supported models](https://qdrant.github.io/fastembed/examples/Supported_Models/)

**Measured fertility** [local measurement, small samples, unreplicated]

| Sample | Words | Tokens (no specials) | Tokens/word | Words that fit in 126 |
|---|---|---|---|---|
| Vietnamese legal, Luật 64/2025 Điều 1–3 excerpt, NFC | 345 | 392 | **1.136** | **~110** |
| Vietnamese legal, hand-written labour-law-style sample, NFC | 177 | 205 | 1.158 | ~109 |
| Vietnamese general/education prose, NFC | 87 | 96 | 1.103 | ~114 |
| English general prose (same content) | 70 | 90 | 1.286 | ~98 |
| English legal ("Article 8. Prohibited acts…") | 61 | 91 | **1.492** | **~84** |
| Same Vietnamese legal text, **NFD** (decomposed diacritics) | 345 | 514 | **1.490** | **~84** |
| Same Vietnamese legal text, **diacritics stripped** | 345 | 532 | 1.542 | ~81 |

- On the NFC legal text, the first 105 whitespace words encode to **123 tokens including specials** (limit 128). The first overflow occurs at **111 words**. [local measurement]
- Example segmentation: `▁Người ▁sử ▁dụng ▁la o ▁động ▁có ▁quyền ▁tuyển ▁dụng ; ▁khoản ▁2 ▁Điều ▁7`. Most syllables are single tokens, but even common syllables can split ("lao" → "la"+"o"). [local measurement]
- The model's built-in normalizer (SentencePiece "Precompiled" charsmap) did **not** recompose NFD input: NFD text cost 31% more tokens than NFC. [local measurement]

**Published fertility context (no direct XLM-R Vietnamese figure found)**
- XLM-R fertility for the Vietnam minority languages Cham ≈ 1.59 and Khmer ≈ 1.84 — [arXiv 2607.08362](https://arxiv.org/pdf/2607.08362) (via search snippet)
- "The Tokenization Tax" (NeurIPS 2026): Vietnamese fertility ratios across six 7–9B LLM tokenizers range from 0.83× (Vietnamese-native vocab) to 1.93× (English-centric BPE), and a 65K English-centric vocab produces worse Vietnamese fertility than a 32K one. These are LLM tokenizers, not XLM-R. — [NeurIPS 2026 page](https://neurips.cc/virtual/2026/164760) (via search snippet)
- Vietnamese "word" is ambiguous because spaces separate syllables, not words. For example, "Bài báo khoa học" is 4 syllables but 2 words ("Bài_báo khoa_học"). — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494). Pham et al.'s Tables 1–2 show word counts are noticeably lower than syllable counts: 38.33% of articles are under 100 words, against 28.86% under 100 syllables. — same source

### Inferences
- **The 105-word / 128-token mismatch is real but language-dependent.** For clean NFC Vietnamese it is safe with only ~3 tokens of headroom. For English legal or technical text (~1.5 tokens/word), only ~84 words are embedded and the last ~20% of each chunk is invisible to dense retrieval. BM25 still sees it, because BM25 uses the full Postgres text. This produces systematic dense/sparse disagreement on chunk tails.
- **Unicode normalization is a hidden multiplier.** `page.get_text()` returns whatever code points the PDF encodes, and Docite does not apply `unicodedata.normalize("NFC", …)`. Any PDF that yields decomposed diacritics would inflate tokens by ~31% and push a 105-word chunk to ~150+ tokens. The same text would also fail exact BM25 matches against NFC queries. NFC normalization at extraction (and on queries) is a one-line, no-regret fix.
- The robust fix is to size chunks with the embedding model's own tokenizer (`tokenizers.Tokenizer.from_file`, already present in the FastEmbed cache) rather than whitespace words. Budget ≤ 126 content tokens for MiniLM (≤ 510 for e5-family), with any breadcrumb prefix counted inside that budget.
- Per meaning unit, Vietnamese uses more whitespace units than English (multi-syllable words), so ~110 syllables carry roughly as much content as ~75–85 English words. The 128-token window holds a few sentences, typically one short Khoản, rarely a whole Điều.

### Gaps
- No peer-reviewed XLM-R (or paraphrase-multilingual-MiniLM) fertility number for Vietnamese was found. The table above is a ~700-word local sample; a FLORES-200 vie_Latn run would give a citable figure.
- Whether real-world Vietnamese PDFs (scanned, legacy TCVN3/VNI fonts, Word-exported) commonly produce NFD or mis-mapped glyphs through PyMuPDF was not measured. This is a plausible risk without sourced prevalence.

## 3. BM25 for Vietnamese: word segmentation, lowercasing, diacritics

### Takeaway
The strongest Vietnamese legal IR systems run BM25/BM25+ (often `rank_bm25`) on **word-segmented, lowercased, stopword-filtered** text (VnCoreNLP or pyvi). No study isolating "segmented vs syllable BM25" with retrieval metrics was found. The evidence that segmentation matters comes from dense models (PhoBERT word-level beats syllable-level) and from segmenter quality benchmarks. On legal data, BM25 alone is weak (Recall@20 0.557, F2 0.221), while BM25 fused with a dense score gives the best results.

### Cited Findings
**BM25 setup and results in Pham et al. (Zalo-derived legal corpus)**
- They use **BM25+ from `rank_bm25`**, **VnCoreNLP word segmentation**, and stopword removal. BM25+ alone scores **Recall@20 0.557, F2 0.221**, against fine-tuned sentence-transformers at Recall@20 0.92–0.957 and F2 0.669–0.727. — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494)
- Fusion: `sqrt(BM25)*cos_sim` gives the best F2 (**0.741**, SPhoBERT-large word), and `BM25*cos_sim` gives the best Recall@20 (**0.970**). Linear α-mixing was rejected because the BM25 and cosine score scales differ by orders of magnitude. — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494)
- Word versus syllable input, **for the dense model**: SPhoBERT-large F2 is 0.727 (word) vs 0.715 (syllable) alone, and 0.741 vs 0.726 fused. Word-level helps word-pretrained PhoBERT, while syllable-level is better for ViBERT (syllable-pretrained mBERT lineage): 0.679 syllable vs 0.669 word. — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494)
- Pham et al.'s comparison table lists earlier systems on the same legal data: XLM-RoBERTa F2 **0.2006**, Attentive CNN F2 0.4774, and ElasticSearch + Attentive CNN Recall@20 0.825. — [arXiv 2209.14494](https://arxiv.org/pdf/2209.14494)

**Other practice and evidence**
- Zalo 2021 top solution (CuongNN218): BM25 generates hard negatives and is fused with cosine scores in post-processing (keep candidates within max_score − 2.6, top 5 for multi-answer questions). It uses PhoBERT-large, ViBERT and (Co-)Condenser at max_seq_length 256. The README does not state the segmenter or a BM25-only score. — [GitHub CuongNN218/zalo_ltr_2021](https://github.com/CuongNN218/zalo_ltr_2021)
- Another Zalo 2021 system uses the VnCoreNLP tokenizer with BM25/TF-IDF to fetch the top 150 candidates for a PhoBERT reranker — [GitHub phuongnm-bkhn/legal_text_retrieval](https://github.com/phuongnm-bkhn/legal_text_retrieval) (via search snippet)
- A Vietnamese embedding model card reports BM25 (word-segmented) NDCG@10 of about 0.70–0.76 on a Zalo legal set, close to dense models. Column headers were not visible and the page is a mirror domain, so this is unverified. — [mirror of Quockhanh05/Vietnam_legal_embeddings](https://hugface-5b9.pages.dev/Quockhanh05/Vietnam_legal_embeddings)
- In machine reading comprehension, pyvi segmentation with BM25 sentence ranking was the best ranker (74.05 vs 68.14 for word-count matching). There was no unsegmented control, and the numbers in the text and the table are inconsistent. — [arXiv 2105.09043](https://arxiv.org/html/2105.09043)
- Segmenter quality: underthesea 74.23% exact F1 vs pyvi 71.37% on one benchmark. That repo has no retrieval evaluation. — [Janehuynh1411/vietnamese-word-seg](https://github.com/Janehuynh1411/vietnamese-word-seg) (via search snippet)
- "Is word segmentation necessary for Vietnamese sentiment classification?" (RIVF 2022): with traditional classifiers, segmentation may not be necessary on social-media data. It matters for deep models when applied before BPE. RDRsegmenter (the VnCoreNLP segmenter) was the most stable of RDRsegmenter/uitnlp/pyvi/underthesea. This is classification, not retrieval. — [arXiv 2301.00418](https://arxiv.org/abs/2301.00418)
- Vietnamese-specific embedding models built on PhoBERT require segmented input. bkai: "INPUT TEXT MUST BE ALREADY WORD-SEGMENTED!" (pyvi/underthesea/RDRSegmenter). dangvantuan/vietnamese-embedding uses pyvi `tokenize`. — [bkai card](https://huggingface.co/bkai-foundation-models/vietnamese-bi-encoder); [dangvantuan card](https://huggingface.co/dangvantuan/vietnamese-embedding)
- Practitioner issue: syllable-level keyword search on Vietnamese hits both word-boundary and accent problems. The suggested fixes are an unaccented shadow column and/or segmenting at ingestion with underthesea/pyvi (unmeasured). — [phuchaitt3/book-rag-app issue #95](https://github.com/phuchaitt3/book-rag-app/issues/95)

### Inferences
- For Docite's BM25 (rank_bm25 over Postgres text), the minimal Vietnamese-aware tokenizer is: NFC normalize → lowercase (`str.lower()` handles Vietnamese capitals correctly) → split on non-word characters.
  - Keep diacritics. Stripping them merges distinct words (e.g., "bán" sell / "bạn" friend / "ban" board all become "ban").
  - Optionally add a diacritic-stripped duplicate token only if users type without accents. That decision is product-driven, and no evidence was found.
- Syllable unigrams already capture much of the lexical signal. Segmentation mainly helps by making compounds like "người_sử_dụng_lao_động" single terms. A cheap middle ground with no new dependency is syllable unigrams plus adjacent-syllable bigrams; this is unmeasured for Vietnamese and is an inference. Adding pyvi (pure-Python CRF, fast, lower accuracy) or underthesea is the evidence-backed option, but no number isolates its BM25 gain.
- Because BM25's absolute score scale differs from cosine scales, the reciprocal-rank fusion already planned in Docite avoids the score-mixing problem Pham et al. hit.
- Segmentation is mandatory only if a PhoBERT-based embedder (bkai, dangvantuan) is adopted. XLM-R-based models (MiniLM, e5, bge-m3, AITeamVN) take raw syllable text.

### Gaps
- No published controlled experiment was found comparing BM25 on syllables vs pyvi vs VnCoreNLP segmentation on the same Vietnamese retrieval set (recall@k/MRR). The effect size is therefore unknown.
- No evidence was found on accent-insensitive BM25 for Vietnamese queries typed without diacritics.

## 4. Vietnamese-capable embedding models: max length, benchmarks, FastEmbed/CPU availability, licenses

### Takeaway
paraphrase-multilingual-MiniLM-L12-v2 is the weakest model on Vietnamese retrieval in VN-MTEB: **14.14 retrieval average, against 34.12 for multilingual-e5-small** at similar size, and 39.84 for bge-m3. Its 128-token limit is a secondary reason to switch; retrieval quality is the primary one. Among FastEmbed built-ins, only `intfloat/multilingual-e5-large` (512 tokens, MIT, 2.24 GB) is a clearly better Vietnamese option with a permissive license. jina-embeddings-v3 is built in (8192 tokens) but is **CC-BY-NC-4.0**. e5-small/base and bge-m3/AITeamVN would need `add_custom_model` or a separate ONNX path.

### Cited Findings
**VN-MTEB** (Pham et al., arXiv 2507.21500, Findings of EACL 2026, pp. 1705–1725)
- The benchmark has 41 datasets across 6 tasks, **machine-translated** from MTEB via an automated framework with quality filtering. Retrieval average is over 15 datasets. — [arXiv 2507.21500](https://arxiv.org/html/2507.21500v1); [ACL Anthology 2026.findings-eacl.86](https://aclanthology.org/2026.findings-eacl.86)
- Retrieval averages (Table 3), with parameters and dimensions as listed in the paper:

| Model | Params | Dim | Retrieval avg |
|---|---|---|---|
| multilingual-e5-large-instruct | 560M | 1024 | **40.88** |
| bge-m3 | 568M | 1024 | **39.84** |
| gte-multilingual-base | 305M | 768 | **38.38** |
| multilingual-e5-large | 560M | 1024 | 37.65 |
| multilingual-e5-base | 278M | 768 | 34.50 |
| halong-embedding | 278M | 768 | 34.45 |
| AITeamVN Vietnamese_Embedding | 568M | 1024 | 34.18 |
| multilingual-e5-small | 118M | 384 | **34.12** |
| bkai vietnamese-bi-encoder | 135M | 768 | 25.37 |
| **paraphrase-multilingual-MiniLM-L12-v2** | listed 33.4M | 384 | **14.14** |

  — [arXiv 2507.21500](https://arxiv.org/html/2507.21500v1)
- Per-dataset examples (Table 16):
  - MSMARCO-VN: MiniLM 9.41 vs e5-large 39.08 / bge-m3 36.22 / gte-multilingual-base 35.16 / bkai 30.12
  - FEVER-VN: MiniLM 29.4 vs gte-multilingual-base 86.24 / bge-m3 70.14
  — [arXiv 2507.21500](https://arxiv.org/html/2507.21500v1)
- The authors found RoPE-based (larger, LLM-based) embedders beat APE-based ones on some tasks, and higher-dimensional models tend to retrieve better. All small CPU-friendly models in the list are APE-based. — [arXiv 2507.21500](https://arxiv.org/html/2507.21500v1)
- Caveats:
  - The 33.4M parameter figure for MiniLM probably excludes the ~96M-parameter embedding matrix (250k × 384). This is inference; e5-small, with the same 12×384 shape, is listed at 118M.
  - VN-MTEB is translated rather than native Vietnamese, and contains no legal-domain dataset among those reported here.

**Zalo Legal 2021 (native Vietnamese legal)**
- AITeamVN card, evaluated on the entire Zalo 2021 training set:

| Model | Acc@1 | Acc@10 | MRR@10 |
|---|---|---|---|
| Vietnamese_Embedding | 0.7274 | 0.9568 | 0.8181 |
| Vietnamese_Embedding_v2 | 0.7262 | – | 0.8149 |
| bkai bi-encoder | 0.7109 | 0.9299 | 0.7951 |
| **BGE-M3** | **0.5682** | 0.8921 | 0.6822 |
| Vietnamese_Reranker | 0.7944 | 0.9740 | 0.8672 |

  The card states "Our model was not trained on this dataset". — [AITeamVN/Vietnamese_Embedding](https://huggingface.co/AITeamVN/Vietnamese_Embedding)
  - Caveat: bkai **was** trained on 80% of the Zalo training set, so its row is contaminated.
- bkai card, on a 20% Zalo held-out split: bkai (PhoBERT-base-v2 trained on MS MARCO + SQuAD v2 + 80% Zalo) scores Acc@1 **73.28**, Acc@10 93.59, MRR@10 **80.73**; MS MARCO-only reaches MRR 58.37; Vietnamese-SBERT 45.30. — [bkai card](https://huggingface.co/bkai-foundation-models/vietnamese-bi-encoder)

**Model specs**
- **paraphrase-multilingual-MiniLM-L12-v2:** 128-token truncation, 384-dim, 0.22 GB (quantized ONNX in FastEmbed), Apache-2.0, ~50 languages, 2019. — [local measurement] fastembed 0.9.1 registry; [FastEmbed supported models](https://qdrant.github.io/fastembed/examples/Supported_Models/)
- **FastEmbed 0.9.1 built-in multilingual dense models** ([local measurement] `TextEmbedding.list_supported_models()`):
  - `paraphrase-multilingual-mpnet-base-v2`: 768-dim, 1.0 GB, Apache-2.0, **512** tokens, ~50 languages
  - `intfloat/multilingual-e5-large`: 1024-dim, 2.24 GB, MIT, **512** tokens, ~100 languages, query/passage prefixes **required**
  - `jinaai/jina-embeddings-v3`: 1024-dim, 2.29 GB, **CC-BY-NC-4.0**, **8192** tokens, ~100 languages
  - `minishlab/potion-multilingual-128M`: 256-dim static embeddings, 0.512 GB, MIT, 512 tokens; no Vietnamese benchmark found
  - **Not built in:** multilingual-e5-small/base, bge-m3, gte-multilingual-base, AITeamVN, bkai, halong
- **FastEmbed custom models:** the README shows `TextEmbedding.add_custom_model(model="intfloat/multilingual-e5-small", pooling=PoolingType.MEAN, normalization=True, sources=ModelSource(hf="intfloat/multilingual-e5-small"), dim=384, model_file="onnx/model.onnx")`. The search did not confirm whether FastEmbed adds the e5 "query: "/"passage: " prefixes, so the caller should add them. — [FastEmbed README](https://github.com/qdrant/fastembed); [raw README](https://raw.githubusercontent.com/qdrant/fastembed/HEAD/README.md)
- **FastEmbed 0.9.1 built-in rerankers (`TextCrossEncoder`):** `BAAI/bge-reranker-v2-m3` (2.27 GB, Apache-2.0); **`BAAI/bge-reranker-v2-m3-int8` (0.57 GB, Apache-2.0)**; `jinaai/jina-reranker-v2-base-multilingual` (1.11 GB, CC-BY-NC-4.0, 1K context). — [local measurement] fastembed registry
- **bge-m3:** max **8192** tokens, dense + sparse + multi-vector, 100+ languages. — [BGE-M3 paper arXiv 2402.03216](https://arxiv.org/abs/2402.03216) (cited in the VLSP 2025 paper; not re-fetched). It was used for Vietnamese legal chunks in VLSP 2025 DRiLL. — [VLSP 2025](https://aclanthology.org/2025.vlsp-1.18.pdf)
- **AITeamVN/Vietnamese_Embedding:** fine-tuned from bge-m3 on ~300k Vietnamese triplets, max_seq_length **2048**, 1024-dim, Apache-2.0. — [HF card](https://huggingface.co/AITeamVN/Vietnamese_Embedding)
- **bkai vietnamese-bi-encoder:** PhoBERT-base-v2, max **256**, requires word-segmented input, Apache-2.0. — [HF card](https://huggingface.co/bkai-foundation-models/vietnamese-bi-encoder)
- **dangvantuan/vietnamese-embedding:** PhoBERT/RoBERTa, ~0.1B params, max **512**, requires pyvi segmentation, Apache-2.0. It reports only STS (mean Pearson 84.21), no retrieval. — [HF card](https://huggingface.co/dangvantuan/vietnamese-embedding)

### Inferences
- **Should Docite switch?** Yes, mainly on quality:
  - Like-for-like CPU cost: multilingual-e5-small has the same 12-layer × 384 shape and 250k XLM-R vocab as the current model (VN-MTEB lists both as 384-dim; e5-small 118M params). It scores **2.4× higher** on VN-MTEB retrieval (34.12 vs 14.14) and allows **512** tokens. It needs `add_custom_model` plus query/passage prefixes, and requires re-embedding all vectors.
  - Built-in, permissive, no custom-model code: `intfloat/multilingual-e5-large` (37.65; ~10× the size, 2.24 GB; ~3–4× slower per token on CPU, an unmeasured estimate).
  - Avoid jina-v3 and jina-reranker-v2 for a SaaS because of CC-BY-NC.
  - bge-m3 / AITeamVN are the best Vietnamese options (bge-m3 39.84 on VN-MTEB; AITeamVN best on Zalo legal) but are ~2.2 GB fp32. They are not FastEmbed built-ins; a custom ONNX export would be needed, and CPU ingest would be slow at long sequence lengths.
- If Docite stays on MiniLM, chunks must be ≤ ~110 Vietnamese syllables (≤ ~84 English words), sized by tokenizer count. Legal Điều will then almost always be split; most Khoản fit.
- With a 512-token model, a single chunk holds ~440 Vietnamese syllables. By Pham et al.'s distribution, roughly 85–90% of Điều would fit whole. That makes "one Điều per chunk, split by Khoản only when oversized" feasible, matching how the benchmarks grade.
- The existing multilingual cross-encoder reranker choice matters too: `bge-reranker-v2-m3-int8` (0.57 GB, Apache-2.0) is a FastEmbed built-in, and on the AITeamVN card a reranker beat all bi-encoders on Zalo legal (MRR@10 0.8672 vs ≤ 0.8181). The reranker's own max length (bge-m3 base, 8192) means it is not the 128-token bottleneck.

### Gaps
- No measured CPU throughput numbers (chunks/s) for e5-small vs MiniLM vs e5-large vs bge-m3 ONNX were found or measured.
- Max sequence lengths for gte-multilingual-base (believed 8192) and multilingual-e5-small/base (believed 512) were not confirmed from fetched model cards in this session.
- jina-embeddings-v3 and dangvantuan are not in the VN-MTEB retrieval table as extracted. The VN-MTEB retrieval sets are translated, and no head-to-head of these models on native Vietnamese legal data with a permissive license was found beyond the AITeamVN card.

## 5. Vietnamese education/math documents: textbook PDF extraction and math QA retrieval

### Takeaway
No public Vietnamese math-textbook QA or retrieval benchmark was found. The closest evidence is an English page-level math-textbook RAG study, and Vietnamese course-document QA work that uses semantic chunking and synthetic QA. Treat Vietnamese education documents as an evaluation gap; a small page-labelled test set would need to be built.

### Cited Findings
- CMU (EDM 2026 poster/demo; arXiv 2509.16780): page-level retrieval QA on an English undergraduate math textbook, with **477 QA pairs each tied to a textbook page**. It compares five embedding-based RAG models, a BM25 baseline and GraphRAG. PDF pages were converted to LaTeX-style Markdown via GPT Vision OCR. — [EDM 2026 paper](https://educationaldatamining.org/edm2026/proceedings/2026.EDM.poster-demo-papers.386/index.html); [arXiv 2509.16780](https://arxiv.org/html/2509.16780v1)
- "Building a Vietnamese math chatbot based on RAG and LLM" (Pham Van Khanh, Pham Vu Anh Tuan; HNUE Journal of Science, DOI 10.18173/2354-1059.2025-0053). Only metadata was retrieved; the dataset and extraction method are unknown. — [VJOL](https://vjol.vista.gov.vn/DHSPHN-KHTN/article/view/139126)
- HAIT journal 2025: Vietnamese–English course documents converted to a QA corpus via semantic chunking, automated QA generation and paraphrase augmentation, plus a fine-tuned multilingual bi-encoder. — [HAIT article](https://hait.op.edu.ua/index.php/journal/article/view/294) (via search snippet)
- ViNumQA (VLSP 2025): >4,000 validated Vietnamese numerical-reasoning question-program-answer triples over financial text, not textbooks. — (via search summary; primary source not retrieved, so flagged)

### Inferences
- Vietnamese textbooks mix prose, numbered exercises ("Bài 1.", "Ví dụ 2"), and formulas that PyMuPDF `get_text` flattens poorly. Math-heavy pages will tokenize badly (symbols, broken superscripts), and lexical/dense retrieval on formulas is unreliable. Page-level citation remains feasible because chunks are already per-page.
- Exercise headings ("Bài", "Ví dụ", "Định lý", "Chương", "§") are natural chunk boundaries, analogous to Điều for legal text. This is an inference with no Vietnamese evidence.

### Gaps
- No Vietnamese textbook PDF extraction study (PyMuPDF vs OCR vs vision-LLM) with accuracy numbers was found.
- No Vietnamese math QA retrieval benchmark with recall/MRR numbers was found.
