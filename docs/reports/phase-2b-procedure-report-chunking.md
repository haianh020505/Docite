# Báo cáo Phase 2b — Loại tài liệu `report` và chữ thường khi embed

Cập nhật: 2026-12-23. Trạng thái: code xong, đã nạp lại database dev.

Spec: `docs/superpowers/specs/2026-12-21-procedure-report-chunking-design.md`.
Kết quả gate (chọn `report` 448, bỏ `procedure`): `docs/reports/phase-2b-procedure-report-gate.md`.

## Kết luận

- **Recall@5 trên t1–t3 tăng 0,948 → 0,969, MRR 0,824 → 0,864** so với Phase 2. Không tenant nào giảm
  Recall@5. Lộ dữ liệu chéo: 0.
- **Báo cáo nhiều bảng (t6):** số câu có đoạn đủ thông tin từ 0/17 (`general`) lên 8/17.
- Phần tăng Recall@5 trên t1–t3 đến từ **chữ thường khi embed**, không phải từ loại `report`.

## Mục tiêu

- Cắt tài liệu nhiều bảng sao cho mỗi đoạn vẫn mang tên cột, đơn vị và kỳ báo cáo.
- Đo xem embed bằng chữ thường có tốt hơn không (P14).
- Không làm giảm chất lượng của các tài liệu đang có.

## Implementation

- `ai/`:
  - Loại `report`: mỗi đoạn bảng (≤ 448 token) lặp lại tên bảng, đơn vị và tên cột; tên cột in trên
    nhiều dòng được gộp lại. Phần chữ vẫn cắt như `general` (≤ 256 token).
  - Tự nhận diện `report` khi từ 40% số trang có bảng.
  - `pipeline.py` viết thường phần header, đoạn và câu hỏi ngay trước khi embed. Văn bản lưu, trích dẫn
    và context gửi cho model trả lời vẫn giữ chữ hoa.
  - `chunker_version` 3.
- `apps/api/`: migration `20261221_0011` cho phép giá trị `report` ở `documents.doc_type` và
  `documents.chunk_method`. Endpoint không đổi.
- `apps/web/`: thêm lựa chọn "Báo cáo / tài liệu nhiều bảng".
- `evals/`: tenant `eval-t5` (quy trình) và `eval-t6` (báo cáo), mỗi tenant 3 tài liệu, 20 câu; chỉ số
  "đoạn đủ thông tin" (context completeness).

## Kết quả

Bộ đo: 21 tài liệu, 2.806 trang, 9.067 đoạn, 180 câu, trong đó 147 câu có đáp án.

### So với Phase 2 trên t1–t3 (96 câu có đáp án)

| Chỉ số | Phase 2 | `report`, chữ gốc | `report`, chữ thường (đã chọn) |
|---|---|---|---|
| Recall@5, khoảng trang | 0,948 | 0,948 | **0,969** |
| Recall@5, trang đầu | 0,896 | 0,896 | 0,927 |
| MRR, khoảng trang | 0,824 | 0,816 | **0,864** |
| MRR, trang đầu | 0,773 | 0,767 | 0,815 |
| Sai tài liệu ở hạng 1 | 2/96 | 2/96 | 1/96 |

### Chữ gốc và chữ thường, cùng các đoạn

| Tenant | Recall@5 | MRR | Đoạn đủ thông tin |
|---|---|---|---|
| t1 | 0,875 → 0,938 | 0,793 → 0,866 | |
| t2 | 1,000 → 1,000 | 0,839 → 0,873 | |
| t3 | 0,969 → 0,969 | 0,817 → 0,852 | |
| t4 slide | 1,000 → 1,000 | 0,924 → 0,924 | |
| t5 quy trình | 0,765 → 0,765 | 0,507 → 0,577 | 6/17 → 6/17 |
| t6 báo cáo | 0,647 → 0,824 | 0,444 → 0,529 | 6/17 → 8/17 |
| **Tất cả** | **0,898 → 0,932** (132 → 137 câu) | **0,750 → 0,799** | 12/34 → 14/34 |

- Luật P14 (không tenant nào giảm Recall@5, MRR chung cao hơn): **đạt**, nên chữ thường áp dụng cho mọi
  tài liệu, không có tùy chọn tắt.
- 5 câu tăng (t1-a24, t1-c07, t6-a02, t6-a11, t6-a14), 0 câu mất. McNemar chính xác, hai phía,
  p = 0,0625: bằng chứng vừa phải.
- Điểm giảm: ở t6, sai tài liệu ở hạng 1 tăng 2/17 → 3/17, và t6-c01 mất đoạn đủ thông tin (hạng 2 → 5).
- Lý do nhiều khả năng: e5-small phân biệt hoa thường, còn biểu mẫu nhà nước viết hoa toàn bộ tiêu đề
  và tên cột. Đây là suy luận, chưa tách riêng để đo.

### Ngưỡng hồi quy

| Ngưỡng | Kết quả |
|---|---|
| Recall@5 t1 ≥ 0,875; t2 ≥ 1,000; t3 ≥ 0,969; t4 ≥ 1,000 | 0,938; 1,000; 0,969; 1,000. Đạt |
| Lộ dữ liệu chéo 0 | 0. Đạt |
| Nạp t3-d1 (424 trang) ≤ 600 s | 411 s khi máy rảnh. Đạt |

t3-d1 mất 730 s trong lượt đo đầy đủ, vì một chương trình khác dùng CPU cùng lúc. Con số nạp chung của
lượt đó (139 s / 100 trang) vì vậy không so được với Phase 2.

### Nhận diện loại

- t1–t4: chỉ t3-d1 đổi loại (`general` → `report`), đúng dự kiến.
- t6: cả ba tài liệu được nhận là `report`.
- t5: t5-d2 (thủ tục trình bày bằng bảng) là `report`; t5-d1 và t5-d3 là `general`.

### MRR của t3 với chữ gốc giảm 0,842 → 0,817

Do ba câu đổi hạng: a01 (2 → 1), a03 (1 → 2), c05 (1 → 5). Với c05, bảng trang 213 trước nằm trong hai
đoạn, giờ gọn trong một đoạn 448 token. Đoạn đủ ý hơn nhưng điểm giống câu hỏi thấp hơn một chút
(0,8888 → 0,8808). Với chữ thường, MRR của t3 là 0,852, cao hơn Phase 2.

## Kiểm chứng

- `ai/`: 140 passed. `evals/`: 53 passed. `apps/api/`: 110 passed. Ruff sạch ở cả ba.
- `alembic check`: No new upgrade operations detected. Downgrade chỉ xem SQL, chưa chạy.
- `apps/web/`: `npm run lint` và `npm run build` đạt. Trang tài liệu được xem bằng API giả lập, với admin
  và member, ở 1280 và 375 px.
- Số "chữ thường" lấy từ script tạm trên các đoạn của lượt đo đầy đủ. Code đã commit được chạy lại trên
  t4 và t6: mọi chỉ số trùng, danh sách kết quả giống 39/40 câu (câu còn lại do tìm gần đúng, xem dưới).
- Kết quả thô: `evals/reports/p3-*.json` (git-ignored).
- Database dev: `scripts/reingest_all.py` nạp lại 4/4 tài liệu trong 3 phút 55 giây; `--dry-run` sau đó báo 0. Số
  dòng đoạn bằng số vector ở cả bốn. Cả bốn vẫn giữ loại cũ (`general` hoặc `slides`); chưa tài liệu dev nào là
  `report`.
- Sửa lỗi có từ trước, phát hiện khi hỏi thử: chạy API theo README thì `GROQ_API_KEY`, `GROQ_MODEL` và
  `CHROMA_DIR` trong `.env` không tới được gói `ai/`, nên chat trả 503. `app/__init__.py` giờ nạp `.env` trước mọi
  module khác. API: 111 passed.
- Hỏi thử trên dữ liệu dev, một câu về bảng và một câu về các bước (viết hoa một phần): đoạn đúng đứng hạng
  1 và câu trả lời đúng ở cả hai. Gọi thẳng `pipeline.answer_question`, chưa qua đăng nhập và giao diện.

## Rủi ro chưa giải quyết

- **Mẫu nhỏ.** Mỗi tenant t5, t6 chỉ có 17 câu có đáp án; một câu bằng 6 điểm phần trăm. Quy tắc gộp tên
  cột được chỉnh khi đã xem các bảng t6, nên biểu mẫu lạ có thể cho kết quả thấp hơn.
- **Ngưỡng từ chối 0,80 gần như không từ chối câu nào.** Câu không có đáp án vẫn có điểm cao nhất từ 0,827
  trở lên, còn câu có đáp án thấp nhất là 0,848. Hai khoảng điểm chồng nhau, nên chỉ nâng ngưỡng không
  tách được hết. No-source accuracy vẫn là 0, như các phase trước.
- **Tìm kiếm của Chroma là gần đúng.** Cùng 432 đoạn của t6-d3 nhưng t6-a10 cho kết quả khác nhau giữa các
  lần tạo index. Chênh lệch một câu giữa hai lượt đo chưa nói lên điều gì.
- **2/9.067 đoạn vượt 512 token khi viết thường** (t5-d2, tối đa 15 token). Phần đuôi đó không có trong
  vector; văn bản lưu vẫn đủ.
- Báo cáo tài chính (t6-d3) và các tên cột bị parser cắt đôi vẫn yếu; chi tiết ở báo cáo gate.

## Quyết định tiếp theo

1. Phase 3: BM25, reranker, và hiệu chỉnh lại ngưỡng từ chối.
