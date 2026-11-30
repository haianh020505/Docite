# Layout/structure-aware PDF parsing and document-type-adaptive chunking for a heterogeneous multi-tenant RAG (Vietnamese law PDF + math textbook in the same tenant)

Scope note: research done 2026-11-12. Target is CPU-only, Python 3.12, PyMuPDF already in the stack, embedding model paraphrase-multilingual-MiniLM-L12-v2 (128-token max), page-level citations required. "Vendor" marks numbers published by the tool's own maker.

## (a) Which PDF parsing tools recover structure (headings, sections, lists, tables, formulas), at what CPU cost, with what license and dependency weight?

### Takeaway
PyMuPDF already gives you most of what you need, cheaply. `get_toc()` returns the PDF outline when the file has one. Font-size heading detection works when there is no outline. pymupdf4llm/PyMuPDF Layout adds Markdown headers, tables and box classes on CPU, but the Layout component's license is unclear. Docling (MIT), Marker (Apache-2.0 code, restricted weights) and MinerU (custom Apache-based license) recover more structure, including LaTeX formulas, but each needs ML models and is roughly 3–16 s/page on x86 CPU. For course scale, a heavy parser is justified only as an optional path for math-heavy documents.

### Cited Findings

**PyMuPDF / pymupdf4llm / PyMuPDF Layout**
- pymupdf4llm `IdentifyHeaders`: "The most popular font size and all smaller sizes are used for body text". Larger sizes are mapped to `#`…`######`, sizes are rounded to integers, and the parameters are `pages`, `body_limit` (default 11, used only when the scan gives no valid information) and `max_levels` (default 6). It must scan the whole document, so it is slower than `TocHeaders`. — [pymupdf4llm API](https://pymupdf.readthedocs.io/en/latest/pymupdf4llm/api.html)
- `TocHeaders` uses `Document.get_toc()` and does not read pages. Limitation: "It will not identify any headers for documents where the table of contents is not available". — [pymupdf4llm API](https://pymupdf.readthedocs.io/en/latest/pymupdf4llm/api.html)
- With `page_chunks=True`, the output includes `page_boxes`, a list of dicts with `index`, `class`, `bbox` and `pos`. The classes are `text, picture, table, caption, title, section-header, page-header, page-footer, list-item, footnote, formula`. — [pymupdf4llm API](https://pymupdf.readthedocs.io/en/latest/pymupdf4llm/api.html); [pymupdf4llm CHANGES.md](https://github.com/pymupdf/pymupdf4llm/blob/main/CHANGES.md) (0.2.8)
- Changelog history: header detection by largest font size on a line arrived in 0.0.19, `max_levels` in 0.0.21 and `TocHeaders` in 0.0.22/0.0.25. In 0.2.0, Layout became optional and the note says "PyMuPDF-Layout is not open source and has its own separate license". In 1.27.2.1 Layout became automatic on `import pymupdf4llm` and can be disabled with `use_layout(False)`. OCR gained `ocr_language` passed to Tesseract (0.2.8) and automatic engine choice (1.27.2.2). Formulas appear only in an old IndexError fix; the changelog shows no formula-to-LaTeX feature. pymupdf4llm itself is dual AGPL-3.0 / commercial (0.0.26). — [pymupdf4llm CHANGES.md](https://github.com/pymupdf/pymupdf4llm/blob/main/CHANGES.md)
- PyMuPDF Layout is a GNN that treats text boxes as graph nodes and runs on CPU. It has 1.3M parameters (PDF features) or 1.8M (fusion), against 20M for Docling's RT-DETR. DocLayNet F1 is 0.8270 / 0.8356 versus 0.8102 for Docling. Artifex claims it is "10× faster" (vendor; benchmark dated Oct 2025). — [Artifex blog](https://artifex.com/blog/pymupdf-layout-10-faster-pdf-parsing-without-gpus); [Artifex DocLayNet eval](https://artifex.com/blog/pymupdf-layout-performance-on-doclaynet-a-comparative-evaluation)
- Artifex blog of 2026-03-16: overall F1 rose from 0.8343 to 0.8640 and page-footer F1 from 0.7493 to 0.8913 (vendor). OCR backends are Tesseract, RapidOCR and PaddleOCR, or a custom `ocr_function`. The post does not state the license. — [Artifex: new PyMuPDF4LLM with Layout](https://artifex.com/blog/introducing-the-new-pymupdf4llm-now-including-layout)
- As of Nov 2026, `pymupdf-layout` 2.1 (2026-11-02) is "an empty package"; the layout code "is now in the pymupdf-2.x package". Releases: 1.28.2 on 2026-08-06, 2.0 on 2026-10-19. — [PyPI pymupdf-layout](https://pypi.org/project/pymupdf-layout/)
- PyMuPDF 2.1 (2026-11-02) is "Dual Licensed - GNU AFFERO GPL 3.0 or Artifex Commercial License" and needs Python >=3.11. "PyMuPDF uses the ONNX Runtime for certain layout analysis features". OCR uses MuPDF's built-in Tesseract integration, which needs tessdata; RapidOCR (ONNX) is an optional extra. — [PyPI pymupdf](https://pypi.org/project/pymupdf/)
- **License conflict (flag):** pymupdf4llm 0.2.0 said Layout "is not open source". PyPI calls the 1.x layout package a commercial extension, and Artifex lists it under PyMuPDF Pro. Third-party pages call it AGPL, and `langchain-pymupdf-layout` is PolyForm Noncommercial. Now that the code is inside PyMuPDF 2.x, which is AGPL/commercial, the effective license must be checked in the 2.x wheel metadata before relying on it. — [search summary of PyPI/Artifex pages](https://pypi.org/project/pymupdf-layout/1.27.2/); [Artifex PyMuPDF Pro](https://artifex.com/products/pymupdf-pro); [pymupdf4llm CHANGES.md](https://github.com/pymupdf/pymupdf4llm/blob/main/CHANGES.md)

**How good is font-size heading detection?**
- No standard benchmark for section-header detection from font size was found. The closest formal number is SciPlore Xtract: a font-size rule extracted titles (not section headers) from scientific PDFs with 77.9% accuracy, against 69.4% for CiteSeer's SVM. — [SciPlore Xtract preprint](https://isg.beel.org/pubs/SciPlore%20Xtract%20--%20Extracting%20Titles%20from%20Scientific%20PDF%20Documents%20by%20Analyzing%20Style%20Information%20(Font%20Size)-preprint.pdf)
- Practitioners score each line by its font size relative to the median body size, plus bold and numeric prefixes such as "3.2.1". Numeric prefixes gave 100% level accuracy in one write-up (single document set, not a benchmark). PyMuPDF reports typography per span, so mixed bold/regular lines must be aggregated first. — [Towards Data Science](https://towardsdatascience.com/building-document-structure-with-loop-engineering-recovering-a-pdfs-outline-from-body-typography-for-rag)
- Kreuzberg's Rust implementation uses heading thresholds relative to body size: minimum 1.2 and level boundaries at 1.4/1.7/2.0. It prefers the PDF structure tree when that tree has at least 3 heading elements and otherwise falls back to font-size clustering. — [kreuzberg hierarchy.rs](https://docs.rs/crate/kreuzberg/4.9.0/source/src/pdf/oxide/hierarchy.rs)
- Bold detection from font metadata is fragile because bold variants are named inconsistently ("Heavy", "700"). — [LlamaIndex glossary](https://www.llamaindex.ai/glossary/bold-and-italic-detection) (vendor glossary)

**Docling (IBM)**
- MIT-licensed. Layout uses an RT-DETR detector trained on DocLayNet; tables use TableFormer. Benchmark: 225 pages, OCR off. Intel Xeon E5-2690, 4 threads: 0.60 pages/s (native backend, 6.16 GB peak RSS) or 0.94 pages/s (pypdfium, 2.42 GB); 16 threads: 0.92 / 1.57 pages/s. Apple M3 Max: 1.27–2.45 pages/s. Tables take "between 2 and 6 seconds" each on CPU. EasyOCR at 216 dpi takes "upwards of 30 seconds per page" on CPU. The 2024 report had no formula model. — [Docling tech report arXiv 2408.09869](https://arxiv.org/html/2408.09869)
- Docling 2025 paper, 89 PDFs / 4,008 pages, average seconds per page on x86 CPU: Docling 2.5.2 3.1 s, Marker 0.3.10 >16 s, MinerU 0.9.3 3.3 s, Unstructured 0.16.5 hi_res 4.2 s. On M3 Max: 1.27 / 4.2 / no completed run / 2.7 s. On an L4 GPU: 0.49 / 0.86 / 0.21 s. — [Docling arXiv 2501.17887](https://arxiv.org/html/2501.17887)
- Formula enrichment: `do_formula_enrichment` runs the CodeFormula model (ds4sd/CodeFormula; a CodeFormulaV2 preset and Granite-Docling-258M also exist) and stores LaTeX on FORMULA items. No CPU speed figure was found. — [Docling enrichments docs](https://docling-project.github.io/docling/usage/enrichments/); [Docling code/formula example](https://docling-project.github.io/docling/examples/code_formula_granite_docling)
- Third-party claims about Docling's CPU speed conflict: ~1.5 pages/s on an unstated CPU ([devtoollab](https://devtoollab.com/blog/best-pdf-parsers-for-rag)) versus "60+ minutes per file" in a benchmark by a competitor's author ([dev.to](https://dev.to/nhirschfeld/i-benchmarked-4-python-text-extraction-libraries-2025-4e7j)). Treat both as low-reliability.

**Marker (Datalab), Marker 2 era**
- Code is Apache-2.0. Weights use a "modified AI Pubs Open Rail-M" license that is free for research, personal use and startups under $5M funding/revenue. Needs Python 3.10+ and PyTorch. Surya OCR/VLM runs behind a local inference server (vLLM on GPU, llama.cpp on CPU). "Inline math is converted to LaTeX automatically in balanced mode"; equations are fenced with `$$`. Tables are rebuilt from the text layer and emitted as HTML. — [Marker README](https://github.com/datalab-to/marker)
- Vendor benchmark (olmocr-bench on one B200 host): Marker balanced 76.0 overall at 2.9 pg/s (GPU), Marker fast 66.6 at 7.4 pg/s, Marker fast without OCR (CPU) 43.6 at 23.7 pg/s, MinerU pipeline 72.7 at 0.54 pg/s, docling 50.3 at 2.1 pg/s, liteparse (CPU) 22.4 at 8.9 pg/s. — [Marker README](https://github.com/datalab-to/marker) (vendor)
- Languages: "all languages"; Vietnamese is not explicitly mentioned. — [Marker README](https://github.com/datalab-to/marker)

**MinerU (OpenDataLab)**
- Current license is the "MinerU Open Source License, based on Apache 2.0 with additional conditions" (older versions were AGPL; not re-verified here). Tiers are flash/basic/standard/advanced. `basic` on ONNX: ~0.8 GB download, 2 GB RAM, runs on CPU. `standard/advanced` on ONNX + llama.cpp: ~2 GB, 8 GB RAM, CPU works. PyTorch/vLLM tiers need a GPU with 8 GB+ VRAM. Default install supports CPU on Windows. LaTeX is an output target. Vietnamese is not listed. — [MinerU README](https://github.com/opendatalab/MinerU)

**Nougat (Meta)**
- Code is MIT; weights are CC-BY-NC (non-commercial). Trained on arXiv/PMC. Works best in English; other Latin languages "might work"; CJK and Russian will not. Outputs `.mmd` (Mathpix Markdown, LaTeX math/tables). A known failure mode is `[MISSING_PAGE]`. — [Nougat README](https://github.com/facebookresearch/nougat)

**Unstructured**
- Partitioning produces typed elements (Title, Table, …). The `hi_res` strategy (detection-model based) is 4.2 s/page on x86 CPU in the Docling comparison. — [Docling arXiv 2501.17887](https://arxiv.org/html/2501.17887); chunking details under (b) below.

**Benchmarks: OmniDocBench (CVPR 2025)**
- 981 pages in 9 types (Book, Slides, Financial Report, Textbook, Exam Paper, Magazine, Academic, Notes, Newspaper). End-to-end v1.0 results:

| Tool | Text Edit EN/ZH | Formula CDM EN/ZH | Table TEDS EN/ZH |
|---|---|---|---|
| MinerU | 0.061/0.215 | 57.3/42.9 | 78.6/62.1 |
| Marker | 0.08/0.315 | 17.6/11.7 | 67.6/49.2 |
| Mathpix | 0.105/0.384 | 62.7/62.1 | 77.0/67.1 |
| Nougat | 0.365/0.998 | 15.1/16.8 | 39.9/0.0 |

  Docling is not included. The paper says pipeline tools do well on academic papers and financial reports, while general VLMs generalize better on slides and handwritten notes. MinerU's textbook text edit distance is 0.102. — [OmniDocBench arXiv 2412.07626](https://arxiv.org/html/2412.07626). These are old versions (Marker pre-2.0, MinerU 0.9); a third-party leaderboard lists MinerU2.5 at Overall 90.93 and Formula CDM 88.86 on a later OmniDocBench version (unverified). — [benchmarklist](https://benchmarklist.com/models/mineru2.5/)

### Inferences
- The cheapest structure signal in the current stack is `doc.get_toc()`. It is free, exact when present, and gives (level, title, page), so it doubles as a section-to-page map for citations. When it is absent, a font-size heuristic over `page.get_text("dict")` spans (size ratio to the modal body size ≥ ~1.2, bold flag, numeric/"Điều N"/"Chương" prefixes) is the documented fallback.
- Upgrading to PyMuPDF 2.x, or using pymupdf4llm with Layout, adds an ONNX Runtime dependency and a license question. Pin or disable it (`use_layout(False)`) until the license is verified.
- On a CPU laptop, Docling/MinerU-basic/Marker-fast-no-OCR are the only plausible heavy parsers. Docling is about 0.6–1.6 pages/s on an old 16-core Xeon, so a 300-page textbook takes about 3–8 minutes, and longer with tables or formula enrichment. That is acceptable only as an opt-in path inside a single-process BackgroundTasks worker.
- Marker without OCR loses its LaTeX advantage, because formulas come from the VLM. CPU LaTeX recovery therefore means Docling CodeFormula, MinerU standard on llama.cpp, or Nougat, which is non-commercial.

### Gaps
- No independent CPU benchmark of pymupdf4llm/Layout, and no measured accuracy of its `formula` box class. It is unclear whether formula boxes are output as text, as images, or skipped.
- Effective license of the layout code inside PyMuPDF 2.x is not confirmed.
- GROBID was not researched (no source fetched). It targets scientific papers and is not relevant to law or textbook PDFs.
- No Vietnamese-specific parsing benchmark for any tool. Vietnamese text extracted from a born-digital text layer by PyMuPDF should be fine, but this was not tested here.
- Docling CodeFormula CPU latency per formula is unknown.

## (b) Evidence that structure/element-based chunking beats fixed-size chunking

### Takeaway
The evidence is moderate and task-dependent. Element-based chunking won on financial reports (Q&A accuracy 53.19% vs 48.23% for the best fixed-size setting). A 2026 independent study found structure-based methods (paragraph/fixed/sentence) all within about 1–3% of each other for in-corpus retrieval, with paragraph slightly best. Semantic chunking rarely pays for its cost, and LLM-proposition chunking is clearly worse. Per-document adaptive selection reported 72% vs 62–64% answer correctness.

### Cited Findings
- **Financial Report Chunking (Jimeno Yepes et al., 2024):** FinanceBench, 141 questions over 80 docs. Elements from Unstructured with the Chipper model. Weaviate, top-10, GPT-4. Manual Q&A accuracy: Base 128 tokens 35.46%, Base 256 36.88%, Base 512 48.23%; element-based variants 51.77–53.19%. Page-retrieval accuracy: Base 256 73.05%, Base 512 68.09%, element "Prefix & Table Description" 67.38%, "Chipper Aggregation" 84.40% vs "Base Aggregation" 83.69%. Element chunking produced 20,843 chunks, against 32,051 for Base 256 and 16,046 for Base 512. The authors claim it gives a good chunk size without tuning. Internal inconsistencies: a "50% vs 53.19%" figure is not in the table, and ROUGE/BLEU are mislabelled as %. — [arXiv 2402.05131v3](https://arxiv.org/html/2402.05131v3)
- **Beyond Chunk-Then-Embed (Zhou, Wang, Koopman, Zuccon, Feb 2026):** BEIR subsets plus GutenQA, four embedders including multilingual-e5-large. Average in-corpus nDCG@10 for E5-large: paragraph 0.4997, fixed-256 0.4863, sentence 0.4828, LumberChunker 0.4830, proposition 0.3883. Structure-based methods are within "1–3%" of each other. Proposition chunking loses 15–27% against paragraph. For in-document retrieval (GutenQA), LumberChunker is best (E5-large 0.5495 vs paragraph 0.4663). Chunk size correlates only weakly with in-corpus effectiveness (r = 0.08–0.18). Contextualized chunking helps in-corpus but hurts in-document retrieval, by as much as −61.66% for LumberChunker with Nomic. — [arXiv 2602.16974](https://arxiv.org/html/2602.16974v1)
- **Semantic chunking (Qu, Bao, Tu; Vectara, 2024):** the extra cost of semantic chunking is not repaid by consistent gains. Its advantage appeared mostly on artificially stitched multi-topic documents; on realistic documents, fixed-size often did as well or better. The embedding model mattered more than chunking. Authors are vendor-affiliated. — [arXiv 2410.13070](https://arxiv.org/html/2410.13070v1); [Vectara blog](https://vectara.com/blog/is-semantic-chunking-worth-the-computational-cost)
- **Meta-Chunking / MoC (2024–2025, LLM-based):** on CRUD single-hop, BLEU-1 was Meta-chunker-1.5B 0.3754, LlamaIndex 0.3620, LumberChunker 0.3456 and semantic chunking 0.3382 (from a secondary summary). MoC routes between small specialized meta-chunkers that emit regex start/end markers. Both need an LLM at ingestion time. — [MoC arXiv 2503.09600](https://arxiv.org/html/2503.09600v2); [Meta-Chunking arXiv 2410.12788](https://arxiv.org/html/2410.12788v3); numbers via [Liner review](https://liner.com/review/moc-mixtures-text-chunking-learners-for-retrievalaugmented-generation-system) (secondary)
- **LumberChunker:** reports +7.37% DCG@20 over the best baseline, with an optimal prompt context of about 550 tokens. It needs an LLM call per boundary. — [Liner review](https://liner.com/review/lumberchunker-longform-narrative-document-segmentation) (secondary); reproduced as 0.5953 vs 0.6099 in [arXiv 2602.16974](https://arxiv.org/html/2602.16974v1)
- **Docling chunkers:** `HierarchicalChunker` makes "one chunk for each individual detected document element", merges list items by default and attaches headers and captions. `HybridChunker` starts from that, "splits chunks only when needed (i.e. oversized w.r.t. tokens)" using a user-supplied tokenizer aligned to the embedder, and merges undersized consecutive chunks that share headings (`merge_peers=True`). It repeats table headers across split tables (`repeat_table_header=True`). `contextualize(chunk)` returns the metadata-enriched text (headings prefix) used for embedding. — [Docling chunking docs](https://docling-project.github.io/docling/concepts/chunking/)
- **Unstructured `by_title`:** a `Title` element closes the current chunk. `max_characters` defaults to 500 (hard cap); `new_after_n_chars` is a soft cap; `combine_text_under_n_chars` merges tiny sections caused by mis-tagged titles. Tables are never combined with text; oversized tables become `TableChunk`. `multipage_sections=True` by default; setting it False keeps pages apart. A spanning chunk has no single `page_number`, so page numbers must be collected from `metadata.orig_elements` (example `{2, 3}`). — [Unstructured chunking docs](https://docs.unstructured.io/open-source/core-functionality/chunking)

### Inferences
- With a 128-token embedder, any structure-based chunker must still split long sections: a HybridChunker-style split-when-oversized and merge-when-small pass under the embedder's tokenizer. A heading-path prefix ("contextualize") eats part of the 128 tokens and should be kept short. One option is to embed the prefix but store and display only the body.
- The gains from structure-aware chunking are modest for pure in-corpus retrieval (about 1–3%), but larger when sections/articles are natural answer units (legal Điều, financial tables). For citations, structure-aware chunking also avoids chunks that mix two unrelated sections.
- For page-level citations, the simplest correct rule is Unstructured's `multipage_sections=False` equivalent: never let a chunk cross a page boundary. A section that spans pages then becomes several chunks sharing the same heading prefix, each carrying one page number. The alternative, a page range from the chunk's origin elements, needs citation UI support for page ranges.
- LLM-based chunkers (LumberChunker, Meta-Chunking, MoC, proposition) are out of budget for CPU-only ingestion and have no consistent in-corpus advantage.

### Gaps
- "Document Segmentation Matters for RAG" was not located; no numbers recorded.
- No study was found that evaluates structure-based chunking on Vietnamese text with a 128-token multilingual MiniLM embedder.
- Full MoC and Meta-Chunking primary tables were not read; the numbers above come from secondary summaries.

## (c) Handling math/formulas so they are retrievable

### Takeaway
No retrieval benchmark specific to formula chunking for RAG was found. Practice and the ARQMath literature point the same way: recover LaTeX when possible, keep each formula in the same chunk as its explanatory sentence, its equation number and its label, never split inside a formula block, and rely on surrounding natural-language text for dense retrieval. Plain PyMuPDF text from math PDFs is degraded, and only ML parsers produce LaTeX.

### Cited Findings
- Formula extraction quality varies widely by tool (OmniDocBench formula CDM, EN): Mathpix 62.7, MinerU 57.3, Marker (old version) 17.6, Nougat 15.1. Among VLMs, Qwen2-VL-72B scores 82.2 and GPT-4o 72.8. Formula edit distance (EN): MinerU 0.278, Mathpix 0.306, Nougat 0.488, Marker 0.53. — [OmniDocBench arXiv 2412.07626](https://arxiv.org/html/2412.07626)
- Marker balanced mode converts inline math to LaTeX through its VLM and fences display equations with `$$`. — [Marker README](https://github.com/datalab-to/marker). Docling `do_formula_enrichment` adds LaTeX to formula items through CodeFormula. — [Docling enrichments](https://docling-project.github.io/docling/usage/enrichments/). The Docling 2024 report had no formula model (listed as future work). — [arXiv 2408.09869](https://arxiv.org/html/2408.09869)
- Practitioner failure modes for math RAG: equations garbled on extraction; Greek letters and subscripts lost; "see equation (3)" references broken when the equation and the reference land in different chunks. Suggested fixes: keep equation labels and numbers, convert LaTeX to Unicode where possible, and add textual descriptions of complex formulas. — [Twig RAG scenarios: math notation](https://help.twig.so/rag-scenarios-and-solutions/chunking/math-notation) (vendor practitioner guide)
- A survey of mathematical knowledge retrieval notes that segmentation is intermediate in difficulty for books and papers, and that chunks need pointers back to their parent documents. — [arXiv 1505.06646](https://arxiv.org/pdf/1505.06646)
- The "AI-Friendly LaTeX" preprint argues that the LaTeX source beats PDFs for math RAG when it is available. AMGPT converted PDFs to LaTeX with Mathpix before RAG. — [arXiv 2406.00031](https://arxiv.org/pdf/2406.00031); search summary
- ARQMath (CLEF 2020–2022): strong systems combine BM25 or BM25+ over words plus LaTeX/symbol-layout-tree tuples with structure-aware formula matching. Applying BPE to raw LaTeX for formula indexing helped. One study of token- and passage-level dense retrievers found the most effective systems were still classic retrieval with hand-crafted structure features. Ensembling recurs. — [ARQMath ensemble paper](https://ceur-ws.org/Vol-2936/paper-06.pdf); [Dense retrieval for math IR](https://ml.paperswithcode.com/paper/evaluating-token-level-and-passage-level); [CEUR Vol-3180 paper-09](https://ceur-ws.org/Vol-3180/paper-09.pdf)

### Inferences
- For a textbook on CPU, the realistic approach is to accept degraded formula text from PyMuPDF and make retrieval depend on the prose around formulas. Concretely: keep a display formula attached to the preceding paragraph and the following "where …" paragraph; never cut a chunk inside a formula block (the layout `formula` boxes from pymupdf4llm or a y-gap heuristic can mark them); keep equation numbers like "(3.2)" and "Định lý 2.1" in the chunk text.
- The 128-token MiniLM embedder is not trained on LaTeX, so LaTeX tokens mostly consume budget without adding meaning. BM25 is where symbols help. The BM25 tokenizer should not drop tokens like `\int`, `x^2` or `sin` and Greek names. One option is indexing a normalized symbol stream (Unicode→ASCII names) in the sparse index only.
- Optional upgrade: run Docling formula enrichment or MinerU only for documents classified as "math-heavy" (see (d)), as a slower background path. The non-commercial Nougat weights rule it out for a SaaS.

### Gaps
- No RAG-specific benchmark measures retrieval quality on math textbooks with and without LaTeX recovery.
- No data on how a 128-token multilingual MiniLM handles LaTeX or Unicode math.
- texify (Datalab) was not checked; it appears to have been folded into Marker/Surya, but this is unverified.
- ARQMath nDCG′ numbers per system were not extracted.

## (d) Document-type-adaptive chunking: can/should the strategy be picked per document automatically?

### Takeaway
Yes, per-document selection has primary evidence. Adaptive Chunking (LREC 2026) picks a chunker per document using five intrinsic metrics: answer correctness 72% vs 62–64%, and 65 vs 49 questions answered. Routing by document-type label exists mainly in patents and practice. For Docite, the simplest viable router is rule-based on cheap signals: a `get_toc()` outline, a regex hit-rate on legal markers ("Điều N.", "Chương", "Khoản"), the share of heading-sized fonts, and the share of math glyphs or formula boxes. Fixed-size/recursive chunking is the fallback.

### Cited Findings
- **Adaptive Chunking (de Moura Júnior, Lelong, Blangero; arXiv 2603.25333, LREC 2026):** selects "the most suitable chunking strategy for each document" by scoring candidate chunkings on five intrinsic metrics: References Completeness, Intrachunk Cohesion, Document Contextual Coherence, Block Integrity and Size Compliance. No QA labels are needed. It adds an LLM-regex splitter and a split-then-merge recursive splitter. Corpus spans legal, technical and social-science documents. Answer correctness was 72% vs 62–64%, and successful answers rose by over 30% (65 vs 49 against a LangChain recursive baseline), "without changing models or prompts". Code: github.com/ekimetrics/adaptive-chunking. — [arXiv 2603.25333](https://arxiv.org/abs/2603.25333); [ACL preview](https://preview.aclanthology.org/ingest-lrec/2026.lrec-main.903/)
- Secondary blog numbers (intrinsic metric mean 91.07% vs 88.62%) are unverified. — [mer.vin](https://mer.vin/2026/05/adaptive-chunking-for-rag-per-document-splitters-without-labelled-qa/)
- **Type classification then strategy routing** appears in Intuit patent US 12,450,274 B1 (Oct 2025): classify a document by section structure, hierarchy or content, then choose a chunking strategy for that class before RAG indexing. This is a patent claim, not an evaluation. — [USPTO gazette](https://patentsgazette.uspto.gov/week42/OG/html/1539-3/US12450274-20251021.html)
- **MoC** routes by granularity (not doc type) among small meta-chunkers. — [arXiv 2503.09600](https://arxiv.org/html/2503.09600v2)
- **"Optimal chunking strategies are task-dependent"**: structure-based for in-corpus retrieval, LumberChunker for in-document retrieval. — [arXiv 2602.16974](https://arxiv.org/html/2602.16974v1)
- **Vietnamese legal documents:** an article (Điều) parser is used as the retrieval unit in Vietnamese civil-law QA ([arXiv 2306.04841](https://arxiv.org/pdf/2306.04841)). An open-source legal assistant splits by Phần/Chương/Điều/Khoản/Điểm, embeds leaf nodes prefixed with the document name, article number and heading path, and stores article and clause numbers for citations ([HF AnTrc2 project](https://huggingface.co/AnTrc2/R2AI2026-BUILD-AI-LEGAL-ASSISTANT)). VLSP 2025 DRiLL entries prepend title and heading hierarchy to articles ([vlsp-1.20](https://preview.aclanthology.org/anlp-naacl/2025.vlsp-1.20.pdf)) or use hierarchical chunking with augmentation ([vlsp-1.18](https://preview.aclanthology.org/anlp-naacl/2025.vlsp-1.18.pdf)) or two-level chunking of 2000 then 450 characters with overlap ([vlsp-1.17](https://preview.aclanthology.org/vol-to-evt/2025.vlsp-1.17.pdf)). Many legal articles exceed 256 tokens ([review of arXiv 2409.13699](https://www.themoonlight.io/review/vietnamese-legal-information-retrieval-in-question-answering-system)). No head-to-head numbers comparing article-level with fixed-size chunking were found.
- OmniDocBench shows parser quality depends on document type (pipeline tools strong on papers and reports, VLMs on slides and notes). — [arXiv 2412.07626](https://arxiv.org/html/2412.07626)

### Inferences
- A per-document rule router fits the constraints: no LLM, milliseconds of CPU, and deterministic, so testable. Suggested routes:
  1. **Legal**: a high hit-rate of `^\s*Điều\s+\d+[a-z]?\.` (plus `Chương [IVXLC]+`, `Khoản`, `Mục`) on line starts. Chunk per Điều, with the heading path "Luật X > Chương II > Điều 5" as a short prefix. Split oversized articles at Khoản/Điểm boundaries, then by tokens (128-token embedder).
  2. **Outlined/structured** (textbook, report): `get_toc()` is non-empty, or heading-font detection finds enough headings. Chunk by section, split by paragraph under a token limit, and never cut inside a formula or table block.
  3. **Fallback**: the existing fixed-size/recursive chunker.
- Add a math flag (share of math-font spans such as CMMI/CMSY/Symbol or math Unicode, or `formula` boxes) as an orthogonal signal. It turns on the "keep formula with neighbouring paragraphs" rule and optional heavy LaTeX parsing.
- Adaptive Chunking's intrinsic-metric selection is a step up from rules: run 2–3 cheap chunkers per document and keep the best by Block Integrity and Size Compliance. It is LLM-free apart from the optional LLM-regex splitter and is evidence-backed, but costs N× chunking and embedding at ingestion.
- Because routing is per document and tenants mix unrelated documents, store the chosen strategy (and parser version) on the document row so re-ingestion is reproducible and evaluation can be sliced by route.

### Gaps
- No published evaluation of rule-based document-type routing (legal vs textbook vs slides) against a single global chunker was found. Benefit evidence is indirect (Adaptive Chunking, legal article-chunking practice).
- No Vietnamese-specific evidence on whether per-Điều chunking beats fixed-size for the 128-token MiniLM.

## (e) Scanned PDFs (no text layer): CPU OCR options for Vietnamese (brief)

### Takeaway
Tesseract with `vie` is the lowest-friction CPU baseline. PyMuPDF already calls Tesseract through MuPDF, and pymupdf4llm passes `ocr_language`. RapidOCR/PaddleOCR (ONNX) is an alternative. No head-to-head Vietnamese benchmark was found. Docling's EasyOCR path is slow on CPU (>30 s/page).

### Cited Findings
- PyMuPDF uses MuPDF's built-in Tesseract OCR (no pytesseract) and needs the tessdata language files. RapidOCR (ONNX) is suggested because it needs no separate Tesseract install. — [PyPI pymupdf](https://pypi.org/project/pymupdf/)
- pymupdf4llm: `ocr_language` is passed to Tesseract (0.2.8); `ocr_dpi=400` (0.2.3); "text-only OCR" triggers when 90% of characters are unreadable (0.2.1); engine choice is automatic (1.27.2.2). — [pymupdf4llm CHANGES.md](https://github.com/pymupdf/pymupdf4llm/blob/main/CHANGES.md). The Layout version also supports PaddleOCR. — [Artifex blog](https://artifex.com/blog/introducing-the-new-pymupdf4llm-now-including-layout)
- Docling EasyOCR: "upwards of 30 seconds per page" on CPU. — [arXiv 2408.09869](https://arxiv.org/html/2408.09869)
- VietOCR (SourceForge) is a GUI frontend for Tesseract, with a ">97%" claim on a reference image (not a benchmark). A different, Transformer-based "vietocr" project exists on GitHub, so the name is ambiguous. — [VietOCR usage](https://vietocr.sourceforge.net/usage.html); [vietnamese-ocr GitHub](https://github.com/bmd1905/vietnamese-ocr)
- PaddleOCR evidence for Vietnamese was found only for Han–Nom manuscripts: fine-tuned PP-OCRv5 raised exact accuracy from 37.5% to 50.0%. This is not modern Vietnamese. — [arXiv 2510.04003](https://arxiv.org/html/2510.04003v1)

### Inferences
- For a course project: detect "no text layer" (very few characters per page) and either mark the document as unsupported or OCR it with Tesseract `vie+eng` through PyMuPDF. Don't add EasyOCR or Docling for this.

### Gaps
- No measured CER/WER for Tesseract `vie`, PaddleOCR or VietOCR-Transformer on modern Vietnamese scans; no CPU pages/s for these engines.
