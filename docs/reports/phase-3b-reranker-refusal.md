# Báo cáo: Phase 3b, xếp lại đoạn và từ chối trước khi gọi mô hình

Cập nhật: 2026-12-26. Trạng thái: code xong, đo xong, đạt cửa kiểm tra.

Plan: `docs/superpowers/plans/2026-12-25-phase-3b-reranker-refusal.md`.

## Kết luận

- **17/33 câu không có đáp án bị từ chối ngay, không gọi mô hình.** Trước đây là 0/33. Đổi lại, 1/147 câu có
  đáp án bị từ chối nhầm.
- **Đoạn đúng đứng đầu ở 120/147 câu**, trước là 109. Recall@5 từ 0,959 lên 0,973, MRR từ 0,840 lên 0,884.
- **Câu gõ không dấu: Recall@5 từ 0,816 lên 0,884**, không câu nào bị từ chối nhầm.
- Mỗi câu hỏi chậm thêm khoảng 1 giây. API cần khoảng 1,4 GB RAM, nhiều hơn trước khoảng 500 MB.
- **Docite vẫn có thể trả lời sai kèm trích dẫn.** Bộ câu hỏi còn ít nhất hai câu như vậy.

## Mục tiêu

- Đưa đoạn đúng lên đầu, và từ chối khoảng một nửa số câu mà tài liệu không trả lời được.
- Không đổi prompt, không migration, không thêm dependency, không ingest lại.

## Implementation

- `retrieval/rerank.py`: cross-encoder `mmarco-mMiniLMv2-L12-H384-v1` bản nén (119 MB, Apache-2.0) đọc câu hỏi
  cùng từng đoạn rồi cho điểm.
- `retrieve()`: tìm theo nghĩa, tìm theo từ, trộn, giữ 8 đoạn, chấm điểm lại. Điểm cao nhất dưới −2,4 thì từ chối.
- Reranker lỗi: ghi log, dùng thứ tự trước khi chấm, không từ chối câu nào.
- Câu không dấu được chấm với đoạn đã bỏ dấu. Chấm với đoạn có dấu thì bản thử từ chối nhầm 36/147 câu.
- Tên mô hình cố định trong code. Biến `RERANKER_MODEL` trong `.env` cũ bị bỏ qua, vì ngưỡng −2,4 chỉ đúng với một
  mô hình.
- Trang giới thiệu: số câu được trả lời là không tìm thấy đổi từ 30/33 thành 31/33.

## Kết quả

180 câu, 6 tổ chức, cùng index với Phase 3a. 0 rò rỉ giữa các tổ chức ở mọi lần chạy.

### Cửa kiểm tra

Các mức này được chốt trước khi đo.

| | Yêu cầu | Đo được |
|---|---|---|
| Thời gian p50 / p95 | ≤ 1.500 / 3.000 ms | 1.019 / 1.801 ms |
| Từ chối câu không có đáp án | ≥ 17/33 | 17/33 |
| Từ chối nhầm | ≤ 1/147 | 1/147 (`t4-a06`) |
| Recall@5 | ≥ 0,959 | 0,973 |
| Tổ chức mất nhiều nhất | ≤ 1 câu | 1 câu |

Số câu bị từ chối đạt vừa đúng mức tối thiểu.

### Trước và sau

| | Phase 3a | Phase 3b |
|---|---|---|
| Recall@5 | 0,959 | **0,973** |
| MRR | 0,840 | **0,884** |
| Đoạn đúng đứng đầu | 109/147 | **120/147** |
| Đoạn đầu tiên thuộc sai tài liệu | 0,020 | 0 |
| Từ chối câu không có đáp án | 0/33 | **17/33** |
| Từ chối nhầm | 0/147 | 1/147 |

| Recall@5 | t1 | t2 | t3 | t4 | t5 | t6 |
|---|---|---|---|---|---|---|
| Phase 3a | 0,969 | 1,000 | 1,000 | 1,000 | 0,824 | 0,882 |
| Phase 3b | 0,969 | 1,000 | 1,000 | 0,941 | 0,882 | 1,000 |

- Thêm được `t1-a16`, `t5-a03`, `t6-a13`, `t6-c03`. Mất `t1-a24` và `t4-a06`.
- Khả năng từ chối khác nhau nhiều giữa các tổ chức: `t4` và `t5` từ chối 3/3 câu, `t2` 2/8, `t6` 0/3.

### Chọn ngưỡng

Luật: trên lưới 0,1, lấy giá trị cao nhất mà chỉ từ chối nhầm tối đa 1/147, rồi lùi một bước.

| Ngưỡng | Từ chối đúng | Từ chối nhầm | Recall@5 |
|---|---|---|---|
| −4,0 | 7/33 | 1/147 | 0,973 |
| −3,0 | 14/33 | 1/147 | 0,973 |
| **−2,4 (dùng)** | **17/33** | **1/147** | **0,973** |
| −2,3 | 18/33 | 1/147 | 0,973 |
| −2,2 | 18/33 | 2/147 | 0,966 |
| −1,0 | 21/33 | 3/147 | 0,959 |
| 0,0 | 23/33 | 6/147 | 0,939 |
| 1,0 | 26/33 | 17/147 | 0,878 |

Ngưỡng được chọn trên chính bộ câu hỏi này. Ở bản thử, chọn trên năm tổ chức rồi kiểm tra trên tổ chức thứ sáu thì
từ chối nhầm 3/147. Vì vậy với tài liệu mới nên chờ đợi **khoảng 2% từ chối nhầm**, không phải 0,7%.

### Câu hỏi bỏ hết dấu

| | Phase 3a | Phase 3b |
|---|---|---|
| Recall@5 | 0,816 | **0,884** |
| Đoạn đúng đứng đầu | 58/147 | **96/147** |
| Đoạn đầu tiên thuộc sai tài liệu | 0,184 | 0,034 |
| Từ chối nhầm | 1/147 | 0/147 |
| Từ chối câu không có đáp án | 0/33 | 3/33 |

Với câu không dấu, gần như mọi câu không có đáp án vẫn do mô hình quyết định.

### Câu trả lời thật

Một lần chạy với `openai/gpt-oss-120b`, 0 câu lỗi. So với [báo cáo trước Phase 3](not-found-answer.md).

| | Trước Phase 3 | Phase 3b |
|---|---|---|
| Câu không có đáp án nhận câu cố định, không kèm nguồn | 30/33 | 31/33 |
| Số lượt gọi mô hình cho 33 câu đó | 33 | 16 |
| Câu có đáp án mà nói không tìm thấy (36 câu của t1, t4, t6) | 2/36 | 2/36 |
| ROUGE-L trung bình của 36 câu | 0,419 | 0,458 |

Những câu thay đổi:

- `t2-n08` trước trả lời sai có trích dẫn, nay nhận câu cố định. Mô hình tự nói không tìm thấy, vì các đoạn gửi đi đã
  khác. Kết quả một lần chạy, có thể đổi ở lần khác.
- `t5-n01` bị từ chối trước khi gọi mô hình. `t2-n01` nhận câu cố định.
- `t4-a06` có đáp án nhưng bị từ chối nhầm.
- **`t3-n06` nay trả lời sai có trích dẫn.** Câu hỏi về trí tuệ nhân tạo, tài liệu nói về trắc nghiệm tâm lý, mô
  hình tự gắn "AI" vào nội dung đó.
- **`t6-a12` nay trả lời sai có trích dẫn, trước đây là không tìm thấy.** Mô hình lấy nguyên giá của tài sản thuê tài
  chính (197.369.772.026) thay vì tài sản sở hữu (309.310.474.540). Bảng đúng nằm cùng trang 73 nhưng bị vỡ khi đọc
  PDF. Recall@5 vẫn tính câu này là đúng, vì chỉ so số trang.
- `t1-n06` trả lời đúng là tài liệu không có quy định, nhưng bằng lời khác nên vẫn kèm nguồn.

### Trên giao diện

Chạy web và API thật trên cơ sở dữ liệu tạm, một văn bản luật 107 trang, ở 1440 và 375 px:

- Câu lạc đề nhận câu cố định, gợi ý, không có nguồn, kể cả sau khi tải lại trang.
- Trong lúc chờ có dòng "Đang tìm kiếm trong tài liệu PDF…". Bấm số trích dẫn mở đúng đoạn, có tô sáng.
- Hai câu hỏi luật tự đặt đều trả lời lệch: lấy mức phạt bổ sung thay cho mức phạt chính của Điều 188, và lấy khung
  tù của Điều 190 cho tội buôn lậu. Điều luật dài bị cắt thành nhiều đoạn, và đoạn sau không nhắc lại đầu điều.

### Thời gian và bộ nhớ

- Laptop i5-8250U, 8 GB RAM. Tạo mô hình lần đầu mất khoảng 1,7 giây.
- Cửa kiểm tra chạy trong môi trường Python của `ai/`. Đo 30 câu trong môi trường của API: p50 1,30–1,37 giây, p95
  2,42–2,59 giây. Vẫn trong giới hạn, biên hẹp hơn.
- Bộ nhớ API: 883 MB sau khi khởi động, khoảng 1.400 MB sau vài câu hỏi đầu.

### Mô hình đã loại

- `BAAI/bge-reranker-v2-m3` bản int8: 12,2 giây cho 12 đoạn.
- `jinaai/jina-reranker-v2-base-multilingual`: giấy phép chỉ cho dùng phi thương mại.
- Chấm 12 đoạn thay vì 8: MRR cao hơn chút (0,894 so với 0,888 ở bản thử) nhưng p95 là 3,09 giây.

## Kiểm tra

- Test của `ai`, `evals`, API đều qua. Test không bao giờ tải mô hình thật.
- Làm hỏng có chủ ý bốn chỗ (chặn event loop, xét điểm thấp nhất thay vì cao nhất, từ chối khi reranker lỗi, không
  ghi traceback): test bắt được cả bốn.

## Rủi ro còn lại

- Cửa kiểm tra đạt sát mức tối thiểu, trên bộ câu hỏi do dự án tự viết.
- Câu trả lời sai có trích dẫn vẫn xảy ra. Người dùng cần mở nguồn để kiểm tra.
- Hai người hỏi cùng lúc dùng chung một CPU, nên mỗi người chờ lâu hơn. Chưa đo.
- Điểm của mô hình nén có thể lệch nhẹ trên CPU khác. Khi đổi máy chạy, nên quét lại ngưỡng.
- Máy chủ cần khoảng 1,4 GB RAM và CPU có AVX2. Các gói miễn phí 512 MB không đủ.

## Quyết định tiếp theo

- Gửi kèm đoạn liền trước và liền sau cho mô hình. Hai câu luật trả lời lệch ở trên là lý do.
- Đọc bảng xoay ngang trong PDF tốt hơn (`t6-a12`).
