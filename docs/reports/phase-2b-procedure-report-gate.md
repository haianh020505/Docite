# Báo cáo gate — loại tài liệu `procedure` và `report`

Cập nhật: 2026-12-22. Trạng thái: gate đã chạy (Task 8, bước 1–4), chờ người dùng quyết trước khi
sửa database, API và web (Task 9–10). Chưa commit.

Spec: `docs/superpowers/specs/2026-12-21-procedure-report-chunking-design.md`.
Plan: `docs/superpowers/plans/2026-12-21-procedure-report-chunking.md`.

## Kết luận

| Loại | Recall@5 so với `general` | Đoạn đủ thông tin so với `general` | Gate | Đề xuất |
|---|---|---|---|---|
| `report`, bảng 448 token | 11/17 so với 10/17 | **6/17 so với 0/17** | Đạt | Giữ |
| `procedure` | 13/17 so với 13/17 | 6/17 so với 5/17 | Đạt, hơn đúng 1 câu | **Bỏ** |

- `report` đạt rõ ràng, nhưng chỉ cải thiện biểu mẫu nhà nước. Báo cáo tài chính (t6-d3) vẫn 0/6.
- `procedure` đạt theo đúng luật của spec, nhưng câu hơn duy nhất đến từ cách cắt bảng, không phải
  từ cắt theo bước. Dùng `report` trên cùng tài liệu cũng được 13/17 và 6/17.

"Đoạn đủ thông tin" (context completeness) là số câu có ít nhất một đoạn trong top 5, thuộc đúng tài
liệu, chứa đủ mọi thứ cần để trả lời. Với bảng, đó là giá trị, tên dòng và tên cột.

## Mục tiêu

- Chứng minh mỗi loại mới tốt hơn `general` trên cùng tài liệu trước khi đưa vào sản phẩm.
- Chọn cỡ nhóm dòng của bảng: 128 hay 448 token.

Luật đạt (P10), cần cả hai: Recall@5 không thấp hơn `general`, và completeness cao hơn `general`.

## Những gì đã sửa trước khi chạy gate

### Cách chấm t6

7 câu của t6-d1 yêu cầu chữ "Quyết toán" làm tên cột. Chữ này có sẵn trong tiêu đề mục ("QUYẾT TOÁN CHI
NGÂN SÁCH…"), nên đoạn không có tên cột vẫn được tính đạt. 17 câu t6 giờ có trường riêng
`column_name`, chỉ khớp trong nội dung đoạn. Câu hỏi, đáp án và trang không đổi.

### Tên cột nhiều dòng (P15)

Biểu mẫu nhà nước in tên nhóm ("So sánh") phía trên tên cột. Trước đây chỉ dòng đầu được lấy, và dòng
đó thường trống. Giờ các dòng tên cột được gộp theo từng cột, với các giới hạn sau:

- Tối đa 4 dòng, chỉ gộp phần nằm trên dòng số liệu đầu tiên. Năm (2016, 2025) không tính là số liệu.
- Bảng không có số thì giữ nguyên, vì không phân biệt được tên cột với dữ liệu.
- Dòng chỉ có ô đầu là tên nhóm dữ liệu, không phải tên cột.

Quét tài liệu thật lộ ra hai kiểu gộp nhầm ở t2-d2 và t5-d2: số âm viết bằng dấu "–", và dòng dữ liệu
bị nhập vào ô góc trống. Cả hai đã sửa và có test.

Số câu có ít nhất một đoạn đủ thông tin trong cả tài liệu, chưa qua tìm kiếm (mức tối đa có thể đạt):

| t6 | `general` | `report` 128 | `report` 448 |
|---|---|---|---|
| Sau khi sửa cách chấm và gộp tên cột | 5/17 | 14/17 | 14/17 |

## Kết quả

Năm lượt chạy lần lượt trên cùng code (đã đối chiếu checksum trước và sau). Mỗi tenant có 17 câu có
đáp án, nên một câu bằng khoảng 6 điểm phần trăm.

### Báo cáo (`eval-t6`)

| Chỉ số | `general` | `report` 128 | `report` 448 |
|---|---|---|---|
| Recall@5 | 10/17 | 8/17 | **11/17** |
| Đoạn đủ thông tin | 0/17 | 5/17 | **6/17** |
| MRR | 0,479 | 0,353 | 0,449 |
| Sai tài liệu ở hạng 1 | 0,118 | 0,294 | 0,118 |
| Số đoạn | 808 | 1.975 | 726 |
| Nạp (s / 100 trang) | 174,6 | 222,5 | 191,3 |

Chọn **448**: hơn 128 ở cả completeness lẫn Recall@5. Ở 128, Recall@5 còn thấp hơn `general`, tức trượt
gate. Mặc định trong `config.py` đã là 448 nên không phải sửa.

Theo tài liệu, `general` → `report` 448:

| Tài liệu | Recall@5 | Đoạn đủ thông tin |
|---|---|---|
| t6-d1 quyết toán ngân sách | 7/8 → 7/8 | 0/8 → 3/8 (a03, a05, c01) |
| t6-d2 chỉ tiêu KT-XH | 3/3 → 3/3 | 0/3 → 3/3 (a07, a08, a09) |
| t6-d3 báo cáo tài chính | 0/6 → 1/6 | 0/6 → 0/6 |

- Cả 6 câu tăng đều có cùng lý do: `general` tìm được đúng dòng số liệu nhưng đoạn không có tên cột,
  còn `report` có. Đây đúng là tác dụng của cách cắt, không phải do `must_contain` sai.
- 6 câu tăng, 0 câu giảm: McNemar chính xác, hai phía, p ≈ 0,03. Mẫu nhỏ nên chỉ là bằng chứng vừa phải.
- MRR giảm nhẹ (0,479 → 0,449): a01 tụt hạng 1 → 4, a02 tụt 1 → 7.

### Quy trình (`eval-t5`)

`report` là lượt đối chứng, không có trong plan.

| Chỉ số | `general` | `procedure` | `report` (đối chứng) |
|---|---|---|---|
| Recall@5 | 13/17 | 13/17 | 13/17 |
| Đoạn đủ thông tin | 5/17 | 6/17 | 6/17 |
| MRR | 0,551 | 0,584 | 0,512 |
| Số đoạn | 777 | 581 | 677 |
| Nạp (s / 100 trang) | 55,1 | 58,6 | không so sánh |

- Câu tăng duy nhất là t5-a05, trong t5-d2, nơi các bước nằm trong **bảng**. `report` cũng đạt câu này.
- t5-d1 (`Bước N`) không tăng câu nào về completeness; t5-d3 (`1. 2. 3.`) đạt 0/7 ở cả ba cách.
- Nguyên nhân: đoạn không mang tên thủ tục. Ở t5-d1 tên thủ tục chỉ là chữ đậm, không phải heading. Ở
  t5-d3 nó là heading, nhưng "I. ĐẠI CƯƠNG" cùng cấp ngay sau đó thay mất nó.
- Điểm có lợi của `procedure`: MRR cao nhất, và t5-a11 từ không tìm thấy lên hạng 1. Đoạn đó vẫn
  không chứa câu trả lời, vì là phần đại cương ở trang 167 còn đáp án ở trang 168.
- 1 câu tăng, 0 câu giảm: p = 1, không phân biệt được với ngẫu nhiên.

### Chung

Cross-tenant leaks 0 ở cả sáu lượt. No-source accuracy 0 và false refusal 0, giống các phase trước:
ngưỡng 0,80 gần như không từ chối câu nào, để Phase 3 xử lý.

## Kiểm chứng

- `ai/`: 167 passed. `evals/`: 53 passed. `apps/api/`: 109 passed. Ruff của `ai/` và `evals/` sạch.
- Gộp tên cột trên t3-d1 (424 trang): 5/439 bảng được gộp, cả 5 đều là dòng tên cột thật.
- t6-d3: 27/96 bảng được gộp, đã xem hết và đều đúng.
- Kết quả thô: `evals/reports/p3-*.json` (git-ignored).

## Rủi ro và giới hạn

- **Đừng khởi động lại API trên nhánh này trước Task 9.** Worker ghi loại nhận diện được vào
  `documents.chunk_method`, mà ràng buộc CHECK chỉ nhận `legal`, `slides`, `general`. Suy ra từ code,
  chưa thử.
- **Cách cắt và câu hỏi cùng dựa trên t6.** Quy tắc gộp được chỉnh khi đã thấy các bảng này, nên kết quả
  trên biểu mẫu lạ có thể thấp hơn.
- **a01, a02, c02 không thể đạt**: parser cắt đôi tên cột ("Quyết" | "toán").
- **Báo cáo tài chính chưa được cải thiện.** Phần lớn câu của t6-d3 không có đoạn đúng trong top 5, nên
  vướng ở bước tìm kiếm trước khi tới cách cắt. BM25 và reranker của Phase 3 có thể giúp vì câu hỏi
  chứa đúng tên khoản mục; chưa đo.
- **Section path của t5-d3 còn sót thẻ `<mark>`**, làm phí ngân sách header. Lỗi có cả ở `general`; sửa
  sẽ đổi đoạn của `general` nên không làm ở đây.
- **Quyền dùng lại t6-d3 chưa rõ.** Chỉ dùng để đo nội bộ, PDF không commit.
- **Chưa đo lại t1–t4** với code mới. Việc này thuộc Task 10, bắt buộc trước khi phát hành vì t3-d1 sẽ
  chuyển sang `report`.

## Quyết định cần người dùng

1. **`report`: giữ, với bảng 448 token.** Đề xuất: đồng ý.
2. **`procedure`: giữ hay bỏ?** Đề xuất: bỏ. Loại này đạt luật nhưng không hơn `report`, trong khi phải
   duy trì thêm một chunker, một quy tắc nhận diện và một lựa chọn trên giao diện. Muốn làm lại thì
   trước hết cần thiết kế cách nhận ra tên thủ tục.

Nếu bỏ `procedure`: xóa khỏi `DocType`, nhận diện, dispatch, config, cùng chunker và test của nó. Quy
trình dạng bảng vẫn có thể dùng `report`, tự động nếu từ 40% số trang có bảng hoặc do admin chọn.

Sau đó: Task 9 (migration, API, web), rồi Task 10 (thử chữ thường khi embed, đo lại toàn bộ,
re-ingest).
