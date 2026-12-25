# Báo cáo: câu trả lời "không tìm thấy" không kèm nguồn

Cập nhật: 2026-12-26. Trạng thái: code xong, đo xong.

Plan: `docs/superpowers/plans/2026-12-25-not-found-answer.md`.

## Kết luận

- **30/33 câu không có đáp án (90,9%) nhận câu cố định và không kèm nguồn** (ngưỡng 90%). Trước khi sửa
  là 0/33.
- Ba câu còn lại: một câu nói không có bằng lời khác, một câu trả lời đúng một phần, một câu trả lời sai
  có trích dẫn (`t2-n08`, để lại cho Phase 3).
- 2/36 câu có đáp án bị báo không tìm thấy, đúng hai câu đã bị như vậy trước khi sửa.

## Mục tiêu

- Khi mô hình chỉ nói là không tìm thấy, chat hiện một câu cố định, không có nguồn, kèm gợi ý sẵn có của web.
- Câu trả lời được một phần thì giữ nguyên nội dung và nguồn.

## Implementation

- `ai/`: `answer_question` nhận ra câu trả lời chỉ gồm một câu "không tìm thấy thông tin" và trả về đúng
  câu từ chối dùng khi không có đoạn nào đạt ngưỡng. Prompt không đổi.
- Câu cố định đổi thành "Tôi không tìm thấy thông tin này trong tài liệu của tổ chức."
- Khác plan một điểm: biểu thức trong plan khớp cả câu như "Không tìm thấy thông tin về phí, nhưng thời hạn
  là 5 ngày [[1]]", nên sẽ xóa mất phần trả lời được. Câu có ";", "nhưng" hoặc "tuy nhiên" nay được giữ
  lại, có ba test.
- `evals/`: `--with-generation` hỏi cả câu không có đáp án, thêm `--kind` và hai chỉ số `Not-found accuracy
  (answers)`, `False not-found rate (answers)`.
- `apps/api/` và `apps/web/` không phải sửa. Không có migration, không có dependency mới.

## Kết quả

### Câu không có đáp án

33 câu, 6 tenant, một lần chạy, index `p3-full`, `openai/gpt-oss-120b`. 0 câu lỗi, 0 rò rỉ giữa các tổ chức.

| | Trước | Sau |
|---|---|---|
| Nhận câu cố định, không kèm nguồn | 0/33 | 30/33 |
| Nói không tìm thấy nhưng vẫn kèm nguồn | 31/33 | 1/33 (`t2-n01`) |
| Trả lời đúng một phần, có nguồn | 1/33 (`t5-n01`) | 1/33 (`t5-n01`) |
| Trả lời sai, có nguồn | 1/33 (`t2-n08`) | 1/33 (`t2-n08`) |

- `t2-n01` trả lời "không có quy định nào liên quan đến hành vi lừa đảo bằng tiền mã hóa". Quy tắc chỉ nhận
  cụm "không tìm thấy thông tin".
- Câu lọt quy tắc thay đổi theo lần chạy: ở lần đo khi viết plan là `t3-n07`, lần này là `t2-n01`.
- `t2-n08` hỏi mức phạt cao nhất của tội tham nhũng và nhận mức phạt tiền của một tội khác.

### Câu có đáp án

36 câu của `t1`, `t4`, `t6`, một lần chạy, so với lần đo trước khi sửa (`reader-t1`, `reader-t4`,
`reader-t6`). 0 câu lỗi, 0 rò rỉ.

| | Trước | Sau |
|---|---|---|
| ROUGE-L `t1` | 0,535 | 0,516 |
| ROUGE-L `t4` | 0,524 | 0,503 |
| ROUGE-L `t6` | 0,225 | 0,238 |
| ROUGE-L trung bình (mục tiêu 0,428 ± 0,02) | 0,428 | 0,419 |
| Nói không tìm thấy (mục tiêu tối đa 2/36) | 2/36 | 2/36 |

- Hai câu nói không tìm thấy là `t6-a04` và `t6-a12`, giống lần đo trước. Bộ câu hỏi có đáp án cho cả hai.
  Trước đây chúng vẫn kèm nguồn, nay nhận câu cố định.
- Chênh lệch ROUGE-L đến từ cách diễn đạt của mô hình ở mỗi lần chạy, vì câu không khớp quy tắc thì được
  giữ nguyên.

### Trên giao diện

Hỏi mô hình thật một câu không có đáp án trong cơ sở dữ liệu tạm: ở 1440 px, và ở 375 px sau khi tải lại
trang, đều hiện câu cố định, gợi ý của web và không có nguồn.

## Rủi ro còn lại

- Mô hình nói không tìm thấy bằng lời khác thì nguồn vẫn hiện.
- Câu trả lời một phần viết trong một câu và nối bằng từ khác ("song", "chỉ nêu") sẽ bị thay bằng câu cố
  định. Chưa gặp trong các câu trả lời đã ghi lại.
- Mỗi con số đến từ một lần chạy trên bộ câu hỏi của dự án.
- Gói Groq miễn phí giới hạn 100 lượt mỗi ngày. Chạy đủ 180 câu với `--with-generation` cần ít nhất hai ngày.

## Quyết định tiếp theo

- Phase 3: từ chối trước khi gọi mô hình, và lỗi trả lời sai ở `t2-n08`.
