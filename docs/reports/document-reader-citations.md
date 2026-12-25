# Báo cáo: đọc tài liệu và trích dẫn đánh số

Cập nhật: 2026-12-24. Trạng thái: code xong, đã đo và kiểm tra trên trình duyệt.

Spec: `docs/superpowers/specs/2026-12-21-document-reader-citations-design.md`.
Plan: `docs/superpowers/plans/2026-12-21-document-reader-citations.md`.

## Kết luận

- **33/34 câu trả lời (97,1%) có số trích dẫn hợp lệ** (ngưỡng 90%).
- **ROUGE-L không giảm: 0,339 → 0,428** (cho phép giảm tối đa 0,02). Không nên đọc đây là câu trả lời
  tốt hơn, xem phần Kết quả.
- Đọc tay 10 câu: **17/17 số trỏ tới đoạn chứng minh được câu đứng trước nó**.

## Mục tiêu

- Mỗi số trong câu trả lời mở đúng đoạn mà LLM đã nhận.
- Mọi thành viên đọc được tài liệu `ready` ngay trong Docite và mở được PDF gốc.

## Implementation

- `ai/`: các đoạn trong prompt được đánh số `[[n]]`. `citations.py` bỏ số không hợp lệ và đánh số lại;
  chỉ đoạn được trích mới trả về. `excerpt` là toàn bộ đoạn, thêm `chunk_index` và `section_path`.
- `apps/api/`: `GET /v1/documents/{id}/chunks` và `GET /v1/documents/{id}/file`, mọi vai trò trong tổ
  chức. Không có migration, không có dependency mới.
- `apps/web/`: khung đọc `DocumentReader` dùng chung cho chat và kho tài liệu, số trích dẫn có xem
  trước, `npm test` cho các hàm thuần trong `reader.ts`.
- `evals/`: bỏ `[[n]]` trước khi tính ROUGE-L.

## Kết quả

36 câu có đáp án, 12 câu mỗi tenant, cùng index trước và sau. Không câu nào lỗi khi sinh câu trả lời.

| Tenant | ROUGE-L trước | ROUGE-L sau | Số từ trung bình mỗi câu trả lời |
|---|---|---|---|
| t1 pháp quy, tài liệu chung | 0,411 | 0,535 | 219 → 129 |
| t4 slide | 0,424 | 0,524 | 141 → 63 |
| t6 báo cáo | 0,181 | 0,225 | 35 → 20 |
| **Tất cả** | **0,339** | **0,428** | |

- Kết quả truy xuất giống hệt ở 35/36 câu, nên thay đổi đến từ prompt. Câu trả lời ngắn đi 41–55%, mà
  đáp án mẫu cũng ngắn, nên ROUGE-L tăng phần lớn nhờ ngắn gọn (suy luận, chưa tách riêng để đo).
- 2 câu ở t6 trả lời "không tìm thấy", không tính vào tỷ lệ có số.
- Câu thiếu số (t6-a11) dùng `【[2]】` thay vì `[[2]]`. Sau lần đo này server nhận cả `【n】` và `【[n]】`
  làm số trích dẫn; bảng trên chưa đo lại.
- Ở t6-a02, đoạn nguồn có đúng con số nhưng không ghi đơn vị "triệu đồng" mà câu trả lời nêu.

### Kiểm tra trên trình duyệt

Một tổ chức tạm có 4 tài liệu (pháp quy, báo cáo, slide, khác). Bố cục chat được kiểm tra ở đúng 1440 và
390 px, kho tài liệu ở đúng 1440 px. Các hành vi còn lại chạy ở cửa sổ rộng hơn (khoảng 2160 và 585 px)
vì trình duyệt thử bị thu phóng.

| Kiểm tra | Kết quả |
|---|---|
| Câu hỏi mới trên từng loại tài liệu | Đạt: số mở đúng đoạn, có tô sáng |
| Chat lưu trước thay đổi | Đạt: "Nguồn tham khảo", bấm vào thì tô sáng đúng đoạn |
| Đổi loại tài liệu rồi mở trích dẫn cũ | Đạt: 7/7 báo "Không xác định được đoạn trích", không tô nhầm đoạn |
| Bấm nhanh hai nguồn, tài liệu đầu trả về chậm hơn | Đạt: khung giữ tài liệu thứ hai |
| Xoá tài liệu ở tab khác rồi bấm số | Đạt: "Tài liệu đã bị xoá" |
| PDF gốc: bình thường, bị chặn cửa sổ, mất tệp | Đạt: đúng trang 13; báo lỗi; báo lỗi và không để lại tab trống |
| Tài khoản thành viên | Đạt: đọc và mở được PDF, không có nút quản trị |
| Chỉ dùng bàn phím | Đạt: số, xem trước, khung đọc, Escape, focus quay về |

Lỗi tìm thấy và đã sửa trong lúc kiểm tra:

- `content-visibility: auto` làm đoạn trích lệch 1.100–2.600 px khỏi vị trí cuộn. Đã bỏ, nên khung vẽ
  toàn bộ tài liệu một lần.
- Trang chat tràn ngang ở 390 px (có từ trước), đẩy số trích dẫn ra ngoài màn hình.
- Dòng tiêu đề bảng bị cắt, thiếu `|` ở cuối, từng hiện ngoài bảng.

Sửa sau khi review PR:

- Chat cũ chỉ lưu 240 ký tự đầu, mà các đoạn của cùng một bảng thường bắt đầu giống nhau (116/167 đoạn ở
  báo cáo thử). Khi có nhiều đoạn khớp trên cùng trang, khung báo "Không xác định được đoạn trích".
- Mỗi lần bấm nguồn, khung tải lại tài liệu, nên không giữ lỗi cũ hoặc nội dung đã bị cắt lại.
- Tài liệu bị xoá trong lúc LLM đang trả lời không còn để lại đoạn trích trong chat.

### Kiểm thử tự động

| Phần | Kết quả |
|---|---|
| `ai/` pytest, Ruff | 152 đạt; sạch |
| `evals/` pytest, Ruff | 54 đạt; sạch |
| `apps/api/` pytest, Ruff, `alembic check` | 122 đạt; sạch; không lệch schema |
| `apps/web/` test, lint, kiểm tra kiểu, build | 16 đạt; sạch; sạch; đạt |

Bỏ bộ lọc `tenant_id` trong code thì hai test 404 của tổ chức khác thất bại, nên chúng thật sự canh ranh
giới này.

## Rủi ro còn lại

- LLM có thể gắn số hợp lệ nhưng sai đoạn. Server chỉ chặn được số không tồn tại.
- Câu trả lời ngắn hơn rõ rệt. Nếu người dùng thấy thiếu ý, chỉnh lại prompt rồi đo lại.
- Chữ trích từ PDF có thể xấu, ví dụ "khithử" hoặc tên cột bị tách ở báo cáo. PDF gốc là chỗ đối chiếu.
- Tài liệu rất dài được tải và vẽ một lần. Tài liệu lớn nhất đã thử có 167 đoạn; thêm phân trang nếu mở
  chậm.
- Mẫu đo nhỏ: 36 câu và 10 câu đọc tay.

## Quyết định tiếp theo

- Câu trả lời "không tìm thấy" vẫn kèm danh sách "Nguồn tham khảo" (spec C3). Có nên ẩn không? Đã quyết
  ngày 2026-12-25: ẩn, xem [báo cáo](not-found-answer.md).
- Có hiển thị chữ đậm và danh sách trong câu trả lời không? LLM vẫn viết `**…**` và nó hiện nguyên ký tự.
- Có thêm `npm test` vào CI không? CI hiện chỉ chạy lint, kiểm tra kiểu và build cho web.
