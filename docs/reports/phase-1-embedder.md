# Báo cáo Phase 1 — Embedder e5-small

Cập nhật: 2026-11-21

## Mục tiêu

- Thay MiniLM bằng `intfloat/multilingual-e5-small` và đo riêng tác động của embedder: giữ nguyên
  cửa sổ 105 từ, chỉ dense, không reranker.
- Chuẩn bị nâng cấp không mất dữ liệu: collection mới, cột `documents.chunker_version` và script
  re-ingest.
- Hiệu chỉnh lại ngưỡng từ chối dense cho e5-small.

## Implementation

- `ai/`:
  - `register_e5_small()` đăng ký bản ONNX (`onnx/model.onnx`, mean pooling, normalize, 384
    chiều) với FastEmbed. Hàm idempotent vì FastEmbed báo lỗi khi đăng ký lần hai.
  - Tiền tố `query: ` / `passage: ` chỉ thêm khi embed; text lưu vào DB không có tiền tố.
  - Collection `docite_chunks_v2` (`AI_CONFIG.chroma_collection`), `AI_CONFIG.chunker_version = 1`.
- `apps/api/`:
  - Migration `20261121_0009` thêm cột `documents.chunker_version SMALLINT NULL`. Worker gán
    giá trị này trong cùng transaction chuyển tài liệu sang `ready`.
  - `reingest_document` / `reingest_outdated(dry_run, tenant_id)` và script
    `scripts/reingest_all.py`. Khi lỗi, tài liệu vẫn `ready`, giữ chunk cũ và được chọn lại ở lần
    chạy sau.
- `evals/`: cờ `--threshold`, `tools/threshold_sweep.py` (chấm lại theo nhiều ngưỡng từ bản ghi đã
  lưu) và `compare.py`.
- Quy trình re-ingest được ghi trong `docs/runbook.md`. Đã chạy trên dev DB theo yêu cầu của người
  dùng: 2/2 tài liệu thành công, có vector trong `docite_chunks_v2`.

## Spike (Task 1)

| Đo | Kết quả |
|---|---|
| Nạp model | 2,2 s |
| Latency embed câu hỏi (50 câu) | p50 12,5 ms, p95 17,5 ms (gate ≤ 100 ms: đạt) |
| Embed passage, `t3-d1` (424 trang, 2.443 cửa sổ) | 66,2 s / 100 trang (MiniLM: 45,1; chậm hơn 47%) |
| Cosine: câu hỏi với cửa sổ đáp án | 0,89–0,94 |
| Cosine: câu hỏi với cửa sổ ngẫu nhiên của tài liệu khác | 0,78–0,82 |
| Cosine tốt nhất của câu no_answer | 0,76–0,86 |

Tốc độ ingest đo trong lần chạy eval (230 s / 100 trang) không dùng được. Lần chạy đó bị Claude Code
dừng vì máy thiếu RAM, sau đó chạy tiếp với `--reuse-index`. Con số tin cậy là 66,2 s / 100 trang
của spike.

## Kết quả

Lần chạy: `run_eval.py --label phase1-e5 --reuse-index` (ngưỡng 0,80), so với `baseline-retrieval`
(cùng cách chạy, chỉ retrieval). Toàn bộ bảng nằm trong `evals/reports/phase1-e5-vs-baseline-retrieval.md`.

| Chỉ số | Baseline | Phase 1 | Thay đổi |
|---|---|---|---|
| Recall@5 | 0,760 | 0,885 | +0,125 |
| MRR | 0,682 | 0,822 | +0,140 |
| Wrong-document rate | 0,031 | 0,010 | −0,021 |
| Wrong-document rate (confusable) | 0,125 | 0,042 | −0,083 |
| No-source accuracy | 0,000 | 0,000 | 0 |
| False refusal rate | 0,000 | 0,000 | 0 |
| Cross-tenant leaks | 0 | 0 | 0 |
| Latency p50 / p95 (ms) | 77 / 115 | 46 / 68 | không chậm hơn (xem dưới) |

| Tenant | Recall@5 | MRR | p50 / p95 (ms) |
|---|---|---|---|
| eval-t1 | 0,781 → 0,875 | 0,690 → 0,815 | 38 / 53 |
| eval-t2 | 0,719 → 0,906 | 0,666 → 0,824 | 45 / 52 |
| eval-t3 | 0,781 → 0,875 | 0,689 → 0,827 | 60 / 74 |

Theo loại câu: answerable Recall@5 0,764 → 0,931. Confusable giữ nguyên 0,750, nhưng MRR tăng
0,684 → 0,742 và wrong-document giảm 0,125 → 0,042. Câu confusable vẫn là phần khó nhất.

- **Rò rỉ chéo tenant được đo bằng probe mới.** Mỗi câu được retrieve thêm một lần với mọi
  `document_id` của corpus, nên chỉ còn bộ lọc `tenant_id` chặn dữ liệu tenant khác. Kết quả 0 ở
  đây chứng minh được bộ lọc tenant, khác với con số 0 của baseline.
- **Latency đo hai lần.** Lần đầu p95 164 ms, vì các câu chậm dồn vào một đoạn liên tiếp (câu
  58–114) khi máy đang tải nặng. Lần đo lại trên cùng index cho p95 68 ms; bảng trên dùng số của
  lần đo lại. Baseline chỉ đo một lần, nên chỉ kết luận được là latency không chậm hơn; mức
  giảm 31/47 ms chưa đủ chắc để coi là cải thiện.

### Kết luận D4

**Không kích hoạt.** Wrong-document rate 0,010 (ngưỡng 0,10), trên câu confusable 0,042 (ngưỡng 0,20).

## Hiệu chỉnh ngưỡng

Quét ngưỡng trên lần chạy thô (`--threshold 0`). Bản ghi của lần chạy thô đã bị lần chạy cuối
(cùng nhãn `phase1-e5`) ghi đè, nên dòng "≤ 0,82" không tái lập được từ file đã lưu; các dòng từ
0,80 trở lên thì tái lập được.

| Ngưỡng | Recall@5 | No-source accuracy | False refusal rate |
|---|---|---|---|
| ≤ 0,82 | 0,885 | 0,000 | 0,000 |
| 0,83 | 0,885 | 0,000 | 0,010 |
| 0,84 | 0,885 | 0,125 | 0,010 |
| 0,86 | 0,875 | 0,542 | 0,031 |
| 0,87 | 0,844 | 0,750 | 0,052 |
| 0,88 | 0,812 | 0,875 | 0,094 |
| 0,90 | 0,604 | 0,958 | 0,312 |

Quy tắc của plan là chọn ngưỡng có no-source accuracy cao nhất mà false refusal không vượt baseline
(0). Mọi ngưỡng có false refusal bằng 0 đều có no-source accuracy bằng 0, nên quy tắc này không chọn
ra được ngưỡng nào có ích. Câu lạc đề hoàn toàn ("Thời tiết Hà Nội hôm nay thế nào?", "Công thức nấu
phở bò ngon?", "Xin chào") vẫn đạt cosine 0,80–0,86 trên index eval.

Người dùng chọn **0,80**: không từ chối nhầm câu nào trên bộ eval, cách 0,03 so với ngưỡng đầu tiên
bắt đầu từ chối nhầm (0,83). Đổi lại, ngưỡng này gần như không từ chối câu nào. Cho đến Phase 3,
lớp chặn duy nhất là LLM tự trả lời "không tìm thấy" khi ngữ cảnh không có đáp án.

## Cấu hình

e5-small (384 chiều, 512 token); cửa sổ 105 từ, chồng 18 từ, theo trang (`chunker_version` 1);
dense top 12; ngưỡng 0,80; collection `docite_chunks_v2`.

## Kiểm chứng

- `ai/`: `pytest tests/ -q` → 16 passed; `ruff check src/ tests/` → sạch.
- `apps/api/`: `pytest tests/` → 94 passed (gồm 5 test re-ingest mới); `ruff check .` → sạch;
  `alembic check` → No new upgrade operations detected. `ruff format --check .` báo 2 file
  (migration 0007 và `tests/unit/test_config.py`), đều lệch format từ trước Phase 1.
- `evals/`: `pytest tests -q` → 28 passed; `ruff check .` → sạch.
- Dev DB: `alembic upgrade head` lên `20261121_0009`; re-ingest 2/2, sau đó `--dry-run` báo 0.

## Rủi ro chưa giải quyết

- Ngưỡng dense gần như không từ chối. Câu no_answer đi đến LLM và có thể bị trả lời sai cho tới khi
  Phase 3 có reranker và ngưỡng mới.
- Ingest chậm hơn khoảng 47% (66 s / 100 trang). Một PDF 400 trang mất khoảng 4–5 phút trên máy dev.
- Re-ingest cần dừng API: Chroma `PersistentClient` chỉ cho một tiến trình ghi. Trong lúc chưa
  re-ingest, tài liệu cũ không có vector trong collection mới, nên chat không tìm thấy nguồn từ chúng.
- Re-ingest xóa vector trước khi ingest lại. Nếu lỗi, tài liệu vẫn `ready` nhưng không tìm được cho
  tới lần chạy sau (script trả exit code 1).
- Collection cũ `docite_chunks` không bị xóa tự động và vẫn giữ text chunk của tài liệu bị xóa sau
  khi đổi embedder (trái với cam kết xóa vector trong `docs/api-contract.md`). Runbook có bước 6 để
  xóa; chưa chạy trên dev, chờ người dùng xác nhận.
- Model e5 được tải từ Hugging Face lần đầu; máy không có mạng cần cache sẵn.

## Quyết định tiếp theo

- Phase 2: adaptive chunking. Với e5-small (512 token), xem lại kích thước cửa sổ.
- Phase 3: BM25, RRF, reranker và hiệu chỉnh lại ngưỡng từ chối trên điểm reranker.
