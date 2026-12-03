# Báo cáo Phase 2 — Chunking theo loại tài liệu

Cập nhật: 2026-12-03

## Mục tiêu

- Thay cửa sổ 105 từ theo trang (`chunker_version` 1) bằng chunking theo **Loại tài liệu**:
  `legal` theo Điều/Khoản, `slides` theo trang, `general` theo heading/đoạn. Phương án này thay
  Adaptive Chunking (D5 cũ), vốn phải embed ba phương án chunking cho mỗi tài liệu.
- Embed mỗi chunk kèm header `{tên tài liệu} › {section path}`, để chunk ngắn vẫn mang ngữ cảnh.
- Tự nhận diện loại; admin ghi đè được khi upload hoặc sau đó.
- Chứng minh bằng eval: t1–t3 so với `phase1-e5`; slide đo trên tenant mới `eval-t4`.

## Implementation

- `ai/`:
  - Package `chunking/`: đọc trang (PyMuPDF, NFC, số trang vật lý), nhận diện loại, ba chunker và
    `split_text` cho đoạn quá dài. Đếm token bằng tokenizer e5-small, không cắt.
  - Ngân sách: `legal`/`slides` ≤ 448 token, `general` ≤ 256, header ≤ 48 (path quá dài bỏ cấp từ
    ngoài vào, giữ tên tài liệu và heading trong cùng). Không overlap.
  - Chroma metadata thêm `page_end`, `section_path`; text lưu không có header. `chunker_version` 2.
  - `EMBED_BATCH_SIZE = 8`: batch 256 làm ONNX hết bộ nhớ với chunk 448 token.
  - `general` bỏ markup của pymupdf4llm khỏi text lưu: `**`/`__`, `#`, `<!-- … -->`, `> ` đầu dòng;
    `<br>` thành dấu cách. Giữ `_nghiêng_` vì dễ làm hỏng định danh.
- `apps/api/`:
  - Migration `20261130_0010`, chỉ thêm cột nullable: `documents.doc_type` (ghi đè, NULL = tự
    động), `documents.chunk_method` (loại đã áp dụng), `chunks.section_path`.
  - Upload nhận `doc_type`. `PATCH /v1/documents/{id}` (admin, chỉ tài liệu `ready`) lưu loại, đặt
    `chunker_version` NULL và re-ingest riêng tài liệu đó trong nền. Một lần chạy cũ không ghi đè
    lần đổi mới hơn.
- `apps/web/`: chọn "Loại tài liệu" khi upload và trên từng dòng (admin); member chỉ xem. Dòng tự
  động hiện `Tự động · {loại đã áp dụng}`.
- `evals/`: tenant `eval-t4` (3 bộ slide, 20 câu), `--tenant`, `--general-max-tokens`, hit tính
  theo khoảng `page_number`–`page_end`, ghi `chunk_method` của từng tài liệu.

## Kết quả

Lần chạy `phase2-g256` (cấu hình đã chọn) so với `phase1-e5` trên t1–t3 và với
`phase2-t4-baseline` (chunker 1) trên t4. Bảng đầy đủ: `evals/reports/phase2-g256-vs-*.md`
(git-ignored). Recall@5 và MRR của t1–t3 lấy từ `phase2-g256-clean`: chạy lại t1–t3 sau khi bỏ
markup pymupdf4llm. Recall@5 không đổi, MRR giảm 0,007 (khoảng trang) và 0,005 (trang đầu).
Wrong-doc, latency và ingest giữ số của `phase2-g256`.

Có hai cách tính trúng trang:
- **Khoảng trang** (luật của spec): trúng nếu trang đáp án nằm trong `page_number`–`page_end`.
- **Trang đầu**: chỉ trúng khi trang đáp án là `page_number`, tức trang mà trích dẫn hiện ra.

Chunk Phase 1 chỉ nằm trên một trang, nên hai cách cho cùng một số.

t1–t3 gộp (96 câu answerable và confusable):

| Chỉ số | Phase 1 | Phase 2 (256) | Thay đổi |
|---|---|---|---|
| Recall@5, khoảng trang | 0,885 | 0,948 | +0,063 |
| Recall@5, trang đầu | 0,885 | 0,896 | +0,010 |
| MRR, khoảng trang | 0,822 | 0,824 | +0,002 |
| MRR, trang đầu | 0,822 | 0,773 | −0,049 |
| Wrong-document rate | 0,010 | 0,021 | +0,010 |
| Wrong-document rate (confusable) | 0,042 | 0,083 | +0,042 |
| No-source accuracy | 0,000 | 0,000 | 0 |
| False refusal rate | 0,000 | 0,000 | 0 |
| Cross-tenant leaks | 0 | 0 | 0 |

Theo tenant (khoảng trang; t4 so với chunker 1):

| Tenant | Recall@5 | MRR | Wrong-doc | p50 / p95 (ms) | Ingest (s / 100 trang) |
|---|---|---|---|---|---|
| eval-t1 | 0,875 → 0,875 | 0,815 → 0,793 | 0,031 → 0,031 | 38/53 → 42/56 | 56,6 |
| eval-t2 | 0,906 → 1,000 | 0,824 → 0,839 | 0,000 → 0,031 | 45/52 → 57/93 | 93,1 |
| eval-t3 | 0,875 → 0,969 | 0,827 → 0,842 | 0,000 → 0,000 | 60/74 → 85/105 | 122,1 |
| eval-t4 | 1,000 → 1,000 | 0,941 → 0,924 | 0,059 → 0,059 | 17/21 → 30/42 | 14,1 → 11,0 |

- No-source accuracy 0 và leak 0 ở mọi tenant, cả trong probe chéo tenant.
- Ingest toàn bộ 86,8 s / 100 trang (general 100,6; legal 45,5; slides 11,0). Phase 1: 66,2 (spike,
  chỉ embed). Phase 1 không có số theo tenant vì lần chạy eval dùng lại index.
- Latency cao hơn Phase 1 ở cả hai lần chạy Phase 2: p95 toàn bộ 95,7 ms (256) và 106,8 ms (448), so
  với 67,7 ms. Mỗi cấu hình chỉ đo một lần và tenant chậm khác nhau giữa hai lần chạy, nên chưa xác
  định được nguyên nhân; cần đo lại ở Phase 3.
- Dòng t4 không so sánh trực tiếp được: baseline dùng index chỉ có t4, còn Phase 2 dùng index bốn
  tenant. Lần chạy chỉ t4 với ngân sách slide 256 đo 15/19 ms.
- D4 không kích hoạt trên t1–t3. t4 chỉ có 3 câu confusable, nên một câu sai (t4-c03) cho 0,333,
  giống hệt chunker 1.

### Kích thước `general`: 256

| | 256 | 448 |
|---|---|---|
| Recall@5 t1–t3, khoảng trang | 0,948 | 0,906 |
| Recall@5 t1–t3, trang đầu | 0,896 | 0,771 |
| Ingest (s / 100 trang) | 86,8 | 105,7 |
| Số chunk (trong đó general) | 8.210 (7.495) | 5.340 (4.625) |

Luật của spec (T6) chọn Recall@5 cao hơn, nên chọn **256** (commit `05393e9`). Ở 448, bộ đóng gói
gộp đoạn chứa đáp án với bảng, hình hoặc đoạn kế bên, làm loãng vector. Ở 256, đoạn đó giữ chunk
riêng. Tính theo trang đầu cũng chọn 256, với cách biệt lớn hơn.

### Phần lớn mức tăng so với Phase 1 đến từ cách tính khoảng trang

Người dùng chọn chỉ ghi nhận điều này trong báo cáo:
- Theo trang đầu, Phase 2 chỉ hơn Phase 1 một câu (0,896 so với 0,885). Phase 1 có một lần tìm
  kiếm HNSW trượt; tìm kiếm chính xác cho Phase 1 0,896, tức là hòa.
- MRR theo trang đầu thấp hơn Phase 1: 0,773 so với 0,822 (riêng t2: 0,824 → 0,716).
- Nguyên nhân: chunk trải nhiều trang (top 5 trung bình 1,21 trang), còn trích dẫn hiện trang đầu.
  5 câu t1–t3 chỉ trúng theo khoảng trang.
- Hiển thị trích dẫn theo khoảng trang (ví dụ "tr. 78–79") để lại làm sau.

### Slide (t4)

- MRR 0,941 → 0,924 do đúng một câu confusable, t4-c03 (hạng 2 → 5). Slide t4-d3 tr. 67 được embed
  nguyên trang (185 token), nên các bullet `contentDescription` không còn được tách riêng như ở cửa
  sổ 105 từ. Tìm kiếm chính xác cho cùng hạng, nên đây không phải nhiễu.
- Đã thử ngân sách slide 256 và 128. Ở 256 không câu nào đổi hạng (slide 185 token không bị cắt).
  Ở 128 MRR còn 0,897: t4-c03 chỉ lên hạng 4 vì một đối thủ bị cắt, còn t4-a14 tụt 1 → 2 vì một
  mảnh 48 token. **Slide giữ 448.**
- Recall@5 (1,000) và wrong-doc (0,059) không đổi. Người dùng chấp nhận mức giảm này và để
  reranker của Phase 3 xử lý.
- t4 chỉ có 17 câu có đáp án: một câu làm MRR đổi khoảng 0,018–0,029.

### CPU gate

`pipeline.ingest_document` trên `t3-d1` (tài liệu lớn nhất, 424 trang, `general`, cấu hình 256, nhận
diện tự động): **440,2 s** cho 424 trang (103,8 s / 100 trang, khoảng 5,2 phút / 300 trang; 1.959
chunk; nạp model 5,7 s không tính). Gate ≤ 10 phút cho 300 trang: **đạt**, cả tài liệu 424 trang
cũng dưới 10 phút. Trong lần chạy eval, cùng tài liệu mất 470,7 s.

## Cấu hình

`chunker_version` 2; `legal`/`slides` 448 token, `general` 256, header 48; không overlap;
e5-small; dense top 12; ngưỡng 0,80; collection `docite_chunks_v2`.

## Kiểm chứng

- `ai/`: `pytest tests/ -v` → 72 passed; `ruff check src/` → sạch.
- `apps/api/`: `pytest tests/ -v` → 107 passed; `ruff check .` → sạch; `alembic check` (chạy bằng
  `python -m alembic`) → No new upgrade operations detected. `ruff format --check .` báo 2 file
  (migration 0007 và `tests/unit/test_config.py`), đều lệch format từ trước Phase 1.
- `apps/web/`: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build` → đều đạt.
- `evals/`: `pytest tests/ -v` → 44 passed.
- Dev DB: `scripts/reingest_all.py --dry-run` báo 2 tài liệu; chạy thật `re-ingested 2/2` (36 s);
  `--dry-run` sau đó báo 0.

## Rủi ro chưa giải quyết

- **Restart giữa lúc re-ingest do đổi loại** để lại tài liệu `ready` không có vector cho tới khi chạy
  `scripts/reingest_all.py`, vì startup recovery chỉ xử lý `processing`. Giờ một thao tác của admin
  qua API cũng gây ra được tình huống này.
- **Trong lúc đổi loại** (khoảng 1–2 phút / 100 trang), tìm kiếm dense không thấy tài liệu vì vector
  bị xóa trước, còn chunk trong PostgreSQL (nguồn cho BM25) giữ bản cũ tới khi commit.
- **Bảng dài:** `general` cắt bảng theo nhóm dòng và không lặp lại dòng tiêu đề. Ví dụ t3-a12 tụt hạng
  5 → 7 khi bảng 4 cột bị chia thành 8 chunk (`phase2-g256`; sau khi bỏ markup: hạng 2).
- **Hợp đồng ngắn** (1–3 trang) chưa được đo khi nhận diện `legal`. Nhận diện slide chỉ đo trên 3 bộ
  slide cùng một template.
- Trích dẫn hiện trang đầu của chunk trải nhiều trang (xem trên).
- Tìm kiếm HNSW có lọc tenant đôi khi trượt (khoảng 1/96 câu mỗi lần chạy; ở lần chạy 448 thành một
  lần từ chối nhầm). Ngoài phạm vi Phase 2.
- Corpus eval: `t1-d1` là Điều 1–126 của Luật Doanh nghiệp in hai lần (tr. 1–94 và 95–188), không
  phải toàn văn luật. Hai bản trùng chiếm 2 chỗ trong top 5 nhưng đều là đáp án đúng.
- Lỗi có từ trước, ngoài phạm vi: đổi tên phiên chat (`PATCH /v1/chat/sessions/{id}`) trả 500 vì
  thiếu refresh sau commit. Phát hiện ở Task 6.
- Cache model FastEmbed nằm trong `%TEMP%` trên ổ C:, vốn gần đầy. Dọn `%TEMP%` buộc tải lại 470 MB
  và đã một lần lỗi os error 112.

## Quyết định tiếp theo

- Phase 3: BM25 + RRF + reranker; đo lại t4-c03, MRR theo trang đầu và latency retrieval (nhiều lần
  chạy); hiệu chỉnh ngưỡng từ chối trên điểm reranker.
- Hiển thị trích dẫn theo khoảng trang ("tr. 78–79").
- Nếu cửa sổ không tìm được khi đổi loại hoặc rủi ro restart thành vấn đề: cho startup recovery chọn
  cả tài liệu `ready` có `chunker_version` NULL, hoặc re-ingest thay thế tại chỗ.
- Sửa lỗi 500 khi đổi tên phiên chat (task riêng).
