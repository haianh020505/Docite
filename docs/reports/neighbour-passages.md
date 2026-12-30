# Báo cáo: gửi thêm đoạn lân cận cho mô hình

Cập nhật: 2026-12-30. Kế hoạch: [plan 9](../superpowers/plans/2026-12-28-09-neighbour-passages.md). Mô hình:
`openai/gpt-oss-120b` qua Groq.

## Kết luận

- **Không đạt, nên không merge code.** Bản mới tốt hơn ở 3 câu và kém hơn ở 4 câu. Điều kiện chốt trước khi đo là hơn ít
  nhất 3 câu.
- Kết quả chỉ cho thấy **chưa có lợi ích rõ ràng**. Chênh lệch −1 câu quá nhỏ để nói tính năng làm câu trả lời tệ đi.
- Sản phẩm giữ nguyên: gửi các đoạn tìm được, không gửi thêm đoạn bên cạnh.

## Mục tiêu và cách làm

Một điều luật hay một mục dài bị cắt thành nhiều đoạn, nên mô hình có thể chỉ thấy một phần. Bản thử gửi thêm đoạn liền trước
và liền sau của 2 đoạn tốt nhất, chỉ khi cùng tài liệu và cùng mục. Mỗi đoạn thêm có số trích dẫn riêng. Bước tìm, ngưỡng từ
chối và câu lệnh cho mô hình không đổi.

## Cách đo

- 72 câu có đáp án, 12 câu cho mỗi tổ chức trong 6 tổ chức đánh giá. Bản cũ là 72 câu trả lời của
  [Phase 3b](phase-3b-reranker-refusal.md).
- **Cả 72 câu có cùng danh sách đoạn tìm được ở hai bản.** Khác biệt chỉ đến từ các đoạn gửi thêm và từ việc mô hình không
  trả lời giống hệt nhau giữa các lần chạy.
- 3 câu trả lời giống hệt nhau. 7 câu chỉ khác về trình bày, được script đánh dấu ngang nhau. Còn lại 62 câu cần đọc.
- Một agent đọc 62 câu mà không biết bên nào là bản mới, rồi so với đáp án mẫu và trang PDF. Người dùng duyệt 7 câu agent
  cho là không ngang nhau trước khi mở khóa.
- Bên đúng hơn thắng. Cả hai cùng đúng hoặc cùng sai là ngang nhau. Văn phong và độ dài không tính.

## Kết quả

| Điều kiện, chốt trước khi đo | Cần | Đo được | Đạt |
|---|---|---|---|
| Số câu tốt hơn trừ số câu kém hơn | ≥ 3 | **−1** (3 tốt hơn, 4 kém hơn, 65 ngang nhau) | **Không** |
| ROUGE-L trung bình | giảm ≤ 0,02 | 0,464 → 0,459 | Có |
| Câu trước trả lời được, nay báo "không tìm thấy" | 0 | 0 | Có |
| Đoạn của tổ chức khác | 0 | 0 | Có |

ROUGE-L theo tổ chức:

| | t1 | t2 | t3 | t4 | t5 | t6 |
|---|---|---|---|---|---|---|
| Bản cũ | 0,568 | 0,542 | 0,479 | 0,523 | 0,414 | 0,260 |
| Bản mới | 0,570 | 0,533 | 0,468 | 0,503 | 0,403 | 0,279 |

### Bốn câu kém hơn

| Câu | Bản mới sai hoặc thiếu gì | Độ tin của người đọc |
|---|---|---|
| `t1-a06` | Diễn đạt sai ý "doanh nghiệp mà mình, người có liên quan của mình làm chủ" | Thấp |
| `t2-a11` | Ghi "sản phẩm kim loại", trang ghi "sản phẩm á kim" | Cao |
| `t3-a11` | Thiếu ý chính: mô hình theo nhu cầu của hệ thống mong muốn, "chứ không phải ngược lại" | Vừa |
| `t5-a04` | Thiếu giấy tờ phải thêm khi người con học nghề hoặc đại học | Vừa |

Nếu tính `t1-a06` là ngang nhau thì kết quả là 3–3, vẫn không đạt.

### Ba câu tốt hơn

| Câu | Bản mới đúng hơn ở đâu | Độ tin của người đọc |
|---|---|---|
| `t1-a09` | Nêu đủ ba khát vọng như đáp án mẫu, bản cũ chỉ nêu hai | Vừa |
| `t2-a04` | Không còn đưa nhầm các trường hợp của khoản 2 (03–07 năm) vào mức 07–12 năm | Cao |
| `t6-a04` | Đọc được số 261.124 triệu đồng, bản cũ báo "không tìm thấy" | Cao |

Ba câu `t2-a03`, `t5-a01` và `t6-a05` sai ở cả hai bản. Đoạn lân cận không sửa được các câu này.

## Chi phí

Đo không gọi mô hình, trên cả 300 câu hỏi, đếm bằng token của e5-small:

| Gửi cho mô hình | Trung bình | p95 | Lớn nhất |
|---|---|---|---|
| Như hiện nay | 1.147 | 1.889 | 2.222 |
| Thêm đoạn lân cận | 1.511 | 2.864 | 3.360 |

Phần tài liệu gửi đi dài thêm khoảng 32%. Tài khoản Groq đang dùng chỉ có 200.000 token mỗi 24 giờ, nên tính năng này còn làm
giảm số câu hỏi được mỗi ngày.

## Giới hạn của phép đo

- **Mỗi bản chỉ chạy một lần.** Chưa đo hai lần chạy cùng một bản khác nhau bao nhiêu, nên không biết phần nào của 3 câu tốt
  hơn và 4 câu kém hơn là do ngẫu nhiên.
- Chưa tìm nguyên nhân của 4 câu kém hơn.
- Chỉ một agent đọc. Người dùng duyệt 7 câu không ngang nhau, không đọc lại các câu ngang nhau.
- `t6-a04` không mù hoàn toàn, vì bước kiểm tra tự động đã cho biết bản cũ báo "không tìm thấy". Trang PDF có con số này.
- Câu trả lời, lựa chọn của người đọc và khóa chỉ nằm trên máy đã đo (`evals/reports/`, `evals/.work/`), không có trong git.

## Quyết định tiếp theo

- Không merge. Code và test nằm trên nhánh `feat/neighbour-passages`.
- Không thử số đoạn khác trên cùng 72 câu này, vì thử đến khi đạt thì kết quả không còn ý nghĩa.
- Nếu làm lại: dùng câu hỏi mới và chạy mỗi bản nhiều lần để biết mức ngẫu nhiên trước.
