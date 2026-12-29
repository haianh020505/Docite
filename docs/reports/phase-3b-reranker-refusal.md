# Báo cáo: Phase 3b, xếp lại đoạn và từ chối trước khi gọi mô hình

Cập nhật: 2026-12-26. Trạng thái: code xong, đo xong, đạt cửa kiểm tra.

Plan: `docs/superpowers/plans/2026-12-25-phase-3b-reranker-refusal.md`.

## Kết luận

- **17/33 câu không có đáp án bị từ chối ngay, không gọi mô hình.** Trước đây là 0/33. Không câu nào
  trong 147 câu có đáp án bị từ chối nhầm.
- **Đoạn đúng đứng đầu ở 121/147 câu**, trước là 109. Recall@5 từ 0,959 lên 0,980, MRR từ 0,840 lên 0,890.
- **Câu gõ không dấu: Recall@5 từ 0,816 lên 0,884**, không câu nào bị từ chối nhầm.
- Mỗi câu hỏi chậm thêm khoảng 1 giây. API cần khoảng 1,4 GB RAM, nhiều hơn trước khoảng 500 MB.
- **Docite vẫn có thể trả lời sai kèm trích dẫn.** Bộ câu hỏi còn ít nhất hai câu như vậy.

## Mục tiêu

- Đưa đoạn đúng lên đầu, và từ chối khoảng một nửa số câu mà tài liệu không trả lời được.
- Không đổi prompt, không migration, không thêm dependency, không ingest lại.

## Implementation

- `retrieval/rerank.py`: cross-encoder `mmarco-mMiniLMv2-L12-H384-v1` bản nén (119 MB, Apache-2.0) đọc câu hỏi
  cùng từng đoạn rồi cho điểm.
- `retrieve()`: tìm theo nghĩa, tìm theo từ, trộn, giữ 8 đoạn, chấm điểm lại. Điểm cao nhất dưới −2,4 thì từ chối,
  chỉ khi câu hỏi là một vế, không có dấu phẩy, dấu chấm hay xuống dòng ở giữa.
- Reranker lỗi: ghi log, dùng thứ tự trước khi chấm, không từ chối câu nào. Tải mô hình lỗi thì 5 phút sau mới
  thử lại.
- Reranker xử lý lần lượt từng câu, để nhiều câu hỏi đầu tiên cùng lúc không tải mô hình nhiều lần.
- Câu không dấu được chấm với đoạn đã bỏ dấu. Chấm với đoạn có dấu thì bản thử từ chối nhầm 36/147 câu.
- Tên mô hình cố định trong code. Biến `RERANKER_MODEL` trong `.env` cũ bị bỏ qua, vì ngưỡng −2,4 chỉ đúng với một
  mô hình.
- Trang giới thiệu: số câu được trả lời là không tìm thấy đổi từ 30/33 thành 31/33.

## Kết quả

180 câu, 6 tổ chức, cùng index với Phase 3a. 0 rò rỉ giữa các tổ chức ở mọi lần chạy.

### Cửa kiểm tra

Các mức này được chốt trước khi đo. Cột cuối đo lại sau khi sửa lỗi của lần review.

| | Yêu cầu | Lần đầu | Bản cuối |
|---|---|---|---|
| Thời gian p50 / p95 | ≤ 1.500 / 3.000 ms | 1.019 / 1.801 ms | 1.203 / 2.338 ms |
| Từ chối câu không có đáp án | ≥ 17/33 | 17/33 | 17/33 |
| Từ chối nhầm | ≤ 1/147 | 1/147 (`t4-a06`) | 0/147 |
| Recall@5 | ≥ 0,959 | 0,973 | 0,980 |
| Tổ chức mất nhiều nhất | ≤ 1 câu | 1 câu | 1 câu |

Số câu bị từ chối đạt vừa đúng mức tối thiểu. Lần đo cuối chạy khi máy chỉ còn khoảng 1 GB RAM trống.

### Trước và sau

| | Phase 3a | Phase 3b |
|---|---|---|
| Recall@5 | 0,959 | **0,980** |
| MRR | 0,840 | **0,890** |
| Đoạn đúng đứng đầu | 109/147 | **121/147** |
| Đoạn đầu tiên thuộc sai tài liệu | 0,020 | 0 |
| Từ chối câu không có đáp án | 0/33 | **17/33** |
| Từ chối nhầm | 0/147 | 0/147 |

| Recall@5 | t1 | t2 | t3 | t4 | t5 | t6 |
|---|---|---|---|---|---|---|
| Phase 3a | 0,969 | 1,000 | 1,000 | 1,000 | 0,824 | 0,882 |
| Phase 3b | 0,969 | 1,000 | 1,000 | 1,000 | 0,882 | 1,000 |

- Thêm được `t1-a16`, `t5-a03`, `t6-a13`, `t6-c03`. Mất `t1-a24`.
- Khả năng từ chối khác nhau nhiều giữa các tổ chức: `t4` và `t5` từ chối 3/3 câu, `t2` 2/8, `t6` 0/3.

### Chọn ngưỡng

Luật ban đầu: trên lưới 0,1, lấy giá trị cao nhất mà chỉ từ chối nhầm tối đa 1/147, rồi lùi một bước. Khi mọi câu
đều có thể bị từ chối, luật cho −2,4. Bảng dưới tính với bản cuối, chỉ từ chối câu một vế:

| Ngưỡng | Từ chối đúng | Từ chối nhầm | Recall@5 |
|---|---|---|---|
| −3,0 | 14/33 | 0/147 | 0,980 |
| **−2,4 (dùng)** | **17/33** | **0/147** | **0,980** |
| −2,3 | 18/33 | 0/147 | 0,980 |
| −2,2 | 18/33 | 1/147 | 0,973 |
| −1,4 | 20/33 | 1/147 | 0,973 |
| −1,0 | 21/33 | 2/147 | 0,966 |
| 0,0 | 23/33 | 4/147 | 0,952 |
| 1,0 | 26/33 | 13/147 | 0,891 |

Với bản cuối, luật trên cho −1,4. Vẫn giữ −2,4, vì từ chối nhầm nặng hơn một lượt gọi mô hình.

Ngưỡng được chọn trên chính bộ câu hỏi này. Trước khi có luật một vế, chọn trên năm tổ chức rồi kiểm tra trên tổ chức
thứ sáu thì từ chối nhầm 3/147. Với tài liệu mới nên chờ đợi khoảng 1–2% từ chối nhầm, không phải 0.

### Cách người dùng viết câu hỏi

Lần review độc lập phát hiện: thêm lời chào hoặc ngữ cảnh trước câu hỏi làm mọi điểm thấp xuống, nên câu có đáp án bị
từ chối. Cửa kiểm tra không thấy, vì 179/180 câu trong bộ là câu đơn. Số câu bị từ chối nhầm, trên 37 câu có đáp án:

| Cách viết | Trước khi sửa | Bản cuối |
|---|---|---|
| "Em chào anh chị ạ, … cho em hỏi với. … Em cảm ơn ạ!" | 22 | 0 |
| "Mình đang chuẩn bị báo cáo cho sếp …. …" | 35 | 0 |
| Như trên, nối bằng dấu phẩy | 26 | 0 |
| Gõ Unicode tổ hợp | 9 | 0 |
| Lời dẫn dài, không có dấu câu nào | 2 | 2 |

- Chỉ chấm câu có dấu "?" thì sửa được lời chào, nhưng từ chối nhầm 5/14 câu cần câu đứng trước nó, ví dụ "Tôi bị mất
  Chứng chỉ hành nghề lưu trữ. Muốn cấp lại thì phải nộp thêm giấy tờ gì?". Vì vậy chọn cách không từ chối.
- Cả 33 câu không có đáp án đều là câu một vế, nên không mất câu từ chối đúng nào.
- Những câu nhiều vế do mô hình quyết định, như trước Phase 3b.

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

Một lần chạy với `openai/gpt-oss-120b`, 0 câu lỗi, trước khi sửa lỗi của lần review. Trong 69 câu này, bản cuối chỉ
đổi hướng xử lý của `t4-a06`. So với [báo cáo trước Phase 3](not-found-answer.md).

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
- `t4-a06` có đáp án nhưng bị từ chối nhầm ở lần chạy này. Hỏi lại bằng bản cuối thì trả lời đúng, dẫn đúng trang 11
  và 13.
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
- Bốn câu hỏi đầu tiên cùng lúc: 7,5 giây cho cả bốn, tính cả tải mô hình. Trước khi sửa, mô hình bị tải bốn lần, tốn
  2,05 GB.

### Mô hình đã loại

- `BAAI/bge-reranker-v2-m3` bản int8: 12,2 giây cho 12 đoạn.
- `jinaai/jina-reranker-v2-base-multilingual`: giấy phép chỉ cho dùng phi thương mại.
- Chấm 12 đoạn thay vì 8: MRR cao hơn chút (0,894 so với 0,888 ở bản thử) nhưng p95 là 3,09 giây.

## Kiểm chứng trên 120 câu mới

Mọi số ở trên đo trên 180 câu đã dùng để chọn ngưỡng. Ngày 2026-12-26, sau khi chốt mọi cấu hình, bộ câu hỏi được
thêm 120 câu (`"split": "holdout"`) viết từ các trang lấy ngẫu nhiên mà chưa câu nào hỏi tới. Cấu hình giữ nguyên.

| | 180 câu cũ | 120 câu mới | Cả 300 câu |
|---|---|---|---|
| Recall@5 | 144/147 (0,980) | 53/54 (0,981) | 197/201 (0,980) |
| Đoạn đúng đứng đầu | 121/147 | 47/54 | 168/201 |
| Từ chối câu không có đáp án | 17/33 (52%) | 39/66 (59%) | 56/99 (57%) |
| Từ chối nhầm | 0/147 | 0/54 | 0/201 |
| Recall@5 khi gõ không dấu | 0,884 | 0,889 | 0,886 |
| Từ chối khi gõ không dấu | 3/33 | 4/66 | 7/99 |

- Ngưỡng −2,4 không bị khớp quá mức với bộ câu hỏi cũ. Khoảng tin cậy 95% trên 300 câu: Recall@5 0,95–0,99, từ chối
  đúng 47–66%, từ chối nhầm không quá khoảng 2%.
- **`t6` (bảng số liệu) không từ chối được câu nào: 0/7 ở bộ mới, 0/3 ở bộ cũ.** Các câu này đều do mô hình quyết định.
- `t5-a17` là câu duy nhất không có đoạn đúng trong 5 đoạn đầu (đứng thứ 8). Bốn câu của `t5` và `t6` có đoạn đưa lên
  thiếu giá trị hoặc thiếu tên thủ tục, kể cả `t5-a17`.
- 0 rò rỉ giữa các tổ chức. Thời gian p50/p95 là 1.380/2.648 ms, câu không dấu 1.620/2.618 ms.
- Chưa sinh câu trả lời bằng Groq cho 120 câu này.

## ROUGE-L trên đủ sáu tổ chức

12 câu có đáp án đầu tiên của mỗi tổ chức, `openai/gpt-oss-120b`, 0 câu lỗi, 0 rò rỉ. `t2` đến `t5` chạy ngày
2026-12-29 trên bản cuối. `t1` và `t6` lấy từ lượt 2026-12-26, trước lần sửa sau review. `t4` chạy lại vì `t4-a06` khi
đó bị từ chối nhầm, nay đã được trả lời đúng. Cột cuối là kết quả đọc cả 72 câu trả lời cạnh đáp án mẫu; câu đáng nghi
và câu có ROUGE-L dưới 0,2 được đối chiếu với trang PDF.

| Tổ chức | Recall@5 | MRR | ROUGE-L | Sai hoặc thiếu ý chính |
|---|---|---|---|---|
| t1 | 1,000 | 1,000 | 0,568 | 1 |
| t2 | 1,000 | 0,917 | 0,542 | 1 |
| t3 | 1,000 | 0,917 | 0,479 | 0 |
| t4 | 1,000 | 1,000 | 0,523 | 0 |
| t5 | 0,833 | 0,628 | 0,414 | 1 |
| t6 | 1,000 | 0,819 | 0,260 | 2, và 1 câu nói không tìm thấy |
| **Trung bình** | **0,972** | **0,880** | **0,464** | **5/72, và 1 câu không tìm thấy** |

Cả năm câu sai đều có kèm trích dẫn:

- `t1-a09`: nêu hai khát vọng, trang 57 có bốn. Đáp án mẫu cũng thiếu một, vì chỉ ghi ba.
- `t2-a03`: gỗ Nhóm IIA trong rừng đặc dụng tự nhiên là từ 01 đến dưới 03 m³. Mô hình lấy mức 05 đến dưới 10 m³ của
  điểm ngay trước đó.
- `t5-a01`: thiếu bản cam kết khi chứng chỉ bị mất, dù nó nằm ngay dưới đơn đề nghị ở trang 3.
- `t6-a05`: lấy số ở sai cột (34.409 thay vì 206.234 triệu đồng).
- `t6-a12`: lấy tài sản thuê tài chính thay cho tài sản sở hữu, như đã nêu ở trên. `t6-a04` có số liệu ở trang 6 nhưng
  mô hình nói không tìm thấy.

Cách đọc ROUGE-L:

- **ROUGE-L không cho biết câu trả lời đúng hay sai.** Trong 6 câu dưới 0,2 có 3 câu đúng (`t1-a11`, `t4-a07`,
  `t5-a05`), còn `t2-a03` sai mà được 0,57. Chỉ dùng nó để so hai bản với nhau.
- `t6` thấp một phần vì đáp án mẫu chỉ là một con số, còn câu trả lời là cả câu.
- Ở `t5`, `t5-a02` và `t5-a11` không có trang đúng trong 5 đoạn đầu, nhưng câu trả lời vẫn đúng.

Hai lỗi hiển thị nhỏ: `t6-a11` để lộ ký hiệu trích dẫn riêng của mô hình (`【1†L1-L7】`), và 5/72 câu dùng dấu chấm
kiểu Trung Quốc (`。`). Cả hai chưa sửa.

Giới hạn: mỗi câu chạy một lần, và một người đọc biết trước đáp án mẫu.

## Kiểm tra

- Test của `ai`, `evals`, API đều qua. Test không bao giờ tải mô hình thật.
- Làm hỏng có chủ ý bốn chỗ (chặn event loop, xét điểm thấp nhất thay vì cao nhất, từ chối khi reranker lỗi, không
  ghi traceback): test bắt được cả bốn.
- Một lần review độc lập xác nhận phần cách ly tổ chức và các con số, tìm ra bốn lỗi, đã sửa kèm test: lời dẫn trước câu
  hỏi, Unicode tổ hợp, tải mô hình nhiều lần cùng lúc, và mỗi câu chờ 18–45 giây khi không tải được mô hình.

## Rủi ro còn lại

- Cửa kiểm tra đạt sát mức tối thiểu, trên bộ câu hỏi do dự án tự viết.
- Câu trả lời sai có trích dẫn vẫn xảy ra. Người dùng cần mở nguồn để kiểm tra.
- **Câu hỏi chung chung hay bị từ chối**: 12/18 câu kiểu "Tài liệu này nói về điều gì?", "Tóm tắt tài liệu này". Không
  đoạn riêng lẻ nào trả lời được chúng. Chat gợi ý hỏi cụ thể hơn.
- Câu chỉ gõ dấu ở một nửa số từ bị từ chối nhầm 8/37 trong một thử nghiệm nhân tạo.
- Nhiều người hỏi cùng lúc phải chờ nhau, khoảng 1–2 giây mỗi người.
- Điểm của mô hình nén có thể lệch nhẹ trên CPU khác. Khi đổi máy chạy, nên quét lại ngưỡng.
- Máy chủ cần khoảng 1,4 GB RAM và CPU có AVX2. Các gói miễn phí 512 MB không đủ.

## Quyết định tiếp theo

- Gửi kèm đoạn liền trước và liền sau cho mô hình. Hai câu luật trả lời lệch ở trên là lý do.
- Đọc bảng xoay ngang trong PDF tốt hơn (`t6-a12`).
