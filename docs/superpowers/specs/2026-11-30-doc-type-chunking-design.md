# Document-type chunking — design

Date: 2026-11-30. Status: decisions approved in conversation (grilling rounds 1–2); this text pending review.
Supersedes: decision D5 and §1–§3 of `2026-11-12-adaptive-chunking-design.md` (Adaptive Chunking).
Keeps from that spec: D1–D4, the header/section-path idea (§4), the evaluation rules (§8) and Phase 3.
Vocabulary: `GLOSSARY.md` (Loại tài liệu, Văn bản pháp quy, Section path).

## Why

The mentor's advice: let the uploader say what kind of document a PDF is, so each kind can get
a processing workflow that fits it. Docite does not limit subject matter, and no public data says
which subjects users upload (research in conversation, 2026-11-30). What changes how a document
should be chunked is its **structure**, not its subject. So the label is a **Loại tài liệu**
(structure), not a topic.

Adaptive Chunking (old D5) is dropped: it embeds three candidate chunkings plus sentence and
window metrics for every document, which multiplies ingest cost, and its evidence is English-only.
Document-type chunking embeds once, is deterministic and is easy to explain.

## Goals

- Văn bản pháp quy are chunked along Điều / Khoản, slides along pages, everything else along
  headings and paragraphs.
- Every chunk is embedded with a header `{document title} › {section path}`, so a short chunk
  still says where it comes from.
- The type is detected automatically; an admin can override it at upload or later.
- The eval proves the change on the existing tenants and measures slides on a new tenant.

## Non-goals

- Per-type query-time workflows (big-to-small, small-to-big, neighbor expansion). Retrieval stays
  one path; chunk boundaries and headers carry the type-specific work.
- Topic labels, department permissions, document routing (D1, D4 unchanged).
- Table-specific chunking (header rows repeated across chunks). Reopened only if eval questions
  about tables fail.
- Slides printed several per page, OCR, LLM-based segmentation.

## Anti-goals

- A label that changes nothing. Every label in the UI selects a different chunker.
- A required choice at upload. "Tự động nhận diện" is the default; most uploads never touch it.
- Any LLM call during ingestion.

## Decisions

| # | Decision |
|---|---|
| T1 | Three types: `legal` (Văn bản pháp quy / quy chế / hợp đồng), `slides` (Slide trình chiếu), `general` (Khác). UI adds "Tự động nhận diện" = no override |
| T2 | `documents.doc_type` = the admin's override (NULL = automatic). `documents.chunk_method` = the type actually applied at the last successful ingest. Re-ingest after a `chunker_version` bump re-detects unless overridden |
| T3 | Detection (measured on the 12 eval PDFs, 2026-11-30): **legal** if ≥ 3 lines match `^\W{0,3}Điều\s+\d+[a-zđ]?\s*\.` and they sit on ≥ 20% of pages (legal PDFs: 0.87 and 0.55; all others ≤ 0.01). **slides** if ≥ 80% of pages are landscape and the median words per page ≤ 120 (the 3 `eval-t4` decks: landscape 1.00, median 28.5 / 38.5 / 45; all 12 other PDFs: landscape 0.00). Otherwise **general** |
| T4 | Legal chunk = one Điều (or one amendment item) if ≤ 448 tokens; longer ones split at Khoản lines, then generically. No small-to-big at query time |
| T5 | Amendment laws: boundaries are unquoted `Điều N.` lines **and** top-level items `N. Sửa đổi / Bổ sung / Bãi bỏ / Thay thế …`; a quoted `“Điều N.` line is content, not a boundary, so each amendment item keeps its lead-in with the quoted text |
| T6 | General chunk size is chosen by eval: 256 vs 448 tokens on t1–t3, higher Recall@5 wins, tie → 448 |
| T7 | New eval tenant `eval-t4` with the 3 slide decks the user placed in `data/raw/` (`Android_Basics_Compose_Unit_1..3.pdf`, 64 / 48 / 69 pages, git-ignored, pinned by SHA-256 in the manifest as local `path` sources) and 20 questions in each deck's language, reviewed by the user. t1–t3 stay unchanged so Phase 1 numbers remain comparable |
| T8 | Changing the type of a ready document re-ingests only that document in the background |

## Design

### Parsing and token counting (`ai/`)

- Page text: PyMuPDF `get_text("text")` per page, NFC-normalized. Used by detection, `legal` and
  `slides`. Page numbers stay physical (a blank page still counts).
- `general` additionally uses `pymupdf4llm.to_markdown(page_chunks=True, use_ocr=False)` (already
  installed, 2.0) for headings (`#` lines) and blocks (blank-line separated). Emphasis markers
  (`**`, `__`) and leading `#` are stripped from stored chunk text; heading words stay.
- Every token count uses the e5-small tokenizer **untruncated, without special tokens**: a deep
  copy of FastEmbed's tokenizer with truncation and padding off (checked 2026-11-30: a long text
  counts 801 tokens on the copy, 512 on FastEmbed's own). Budget:
  chunk ≤ 448, header ≤ 48, plus `passage: ` and special tokens < 512.

### Chunkers

| Type | Boundaries | Section path | Small pieces | Oversized pieces |
|---|---|---|---|---|
| `legal` | unquoted `Điều N.` lines and amendment items (T5) start a segment; `Chương`/`Mục` lines only update the section path; text before the first boundary is its own segment | last `Chương …` › last `Mục …` › current `Điều N. Tiêu đề` (or the amendment item's first line) | kept as they are (a short Điều is still one unit) | split at Khoản lines (`^\d+\.\s`), then generic split |
| `slides` | each page | first non-empty line of the first page | page < 40 tokens merges into the next page | generic split |
| `general` | heading lines always start a chunk; blocks packed up to the eval-chosen size | enclosing headings, outer → inner | a heading with no body before the next heading joins the next chunk | split at newline, then sentence end, then space |

- A `legal` override on a document with no boundaries still works: the whole text is one segment
  and gets the oversized rule.
- No overlap between chunks (the header carries the context).
- Each chunk records `page_number` (first page) and `page_end` (last page).

### Header and storage

- Embedded text: `passage: {title} › {section path}\n{chunk text}`; title = the display filename
  without extension, `_` and `-` read as spaces; header cut to 48 tokens. (My call: PDF metadata
  titles are unreliable; all 3 `eval-t4` decks carry the title "Presentation".)
- Stored (PostgreSQL `chunks.content`, Chroma document) = chunk text only, so citations show body
  text.
- Chroma metadata adds `page_end`, `section_path`. `PageChunk` adds `page_end`, `section_path`.
  Vectors written by chunker 1 lack both until re-ingested; reads default `page_end` to
  `page_number` and `section_path` to empty.
- One additive migration: `documents.doc_type VARCHAR(16) NULL`, `documents.chunk_method
  VARCHAR(16) NULL` (both CHECK in `legal`, `slides`, `general`), `chunks.section_path TEXT NULL`.
- `chunker_version` → 2; `scripts/reingest_all.py` re-chunks every ready document.

### API

- `POST /v1/documents`: optional multipart field `doc_type` (`legal` | `slides` | `general`);
  absent = automatic; other values → 422 `Loại tài liệu không hợp lệ.`
- `PATCH /v1/documents/{id}`, admin only, JSON `{"doc_type": "legal" | "slides" | "general" | null}`.
  Only `ready` documents (otherwise 409 `Chỉ đổi được loại của tài liệu đã sẵn sàng.`). Same value →
  200 without re-ingest. Otherwise the value is saved, `chunker_version` is set to NULL, and
  `reingest_document` runs in the background. It reads `doc_type` from the row when it runs, so
  two quick changes converge on the last one. A re-ingest that fails or is cut by a restart
  leaves `chunker_version` NULL, so `scripts/reingest_all.py` retries it (my call: without
  this, a failed type change leaves a ready document with no vectors and nothing selects it).
- **Correction to the conversation:** `reingest_document` deletes the document's vectors before
  re-embedding, so during a type change the document stays `ready` but is **not searchable** for
  about the ingest time (Phase 1: ~66 s per 100 pages). Accepted for now; a swap-in-place
  re-ingest is a later change if this window matters.
- Document payloads add `doc_type` and `chunk_method`.

### Web (`apps/web`)

- Admin: a "Loại tài liệu" select next to the upload area (default "Tự động nhận diện"), applied
  to the next upload.
- Table column "Loại tài liệu": admins get a select per ready row (changing it calls PATCH);
  members see text. Automatic rows show `Tự động · {applied type}`.

### Evaluation

- Runner: `--tenant` filter (repeatable), hits use `page_end`, `--general-max-tokens` override,
  `chunk_method` recorded per ingested document.
- Order: `eval-t4` baseline on the current chunker first, then the new chunker at 256 and 448,
  compared with `phase1-e5` on t1–t3 and with the t4 baseline on t4. Leaks must be 0.
- CPU gate: ingest of a 300-page general PDF ≤ 10 minutes on the dev laptop.

## Left to the builder

Exact regexes beyond the ones above, function names, the internal shape of the general packer,
UI copy beyond the labels named here.

## Risks

- Detection is tuned on 2 legal and 10 non-legal PDFs; short contracts (1–3 pages) are unmeasured.
- Slide detection is measured on 3 decks of one course with one template; other templates
  (portrait handouts, dense lecture notes exported as slides) are unmeasured.
- `pymupdf4llm` heading detection relies on font size; decorative PDFs may lose headings (blocks
  and sentences still split them).
- Chunks spanning pages cite their first page.
- The unsearchable window during a type change (above).
