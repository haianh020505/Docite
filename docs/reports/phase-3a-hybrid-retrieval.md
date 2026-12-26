# Báo cáo: Phase 3a, tìm theo nghĩa kết hợp tìm theo từ

Cập nhật: 2026-12-26. Trạng thái: code xong, đo xong.

Plan: `docs/superpowers/plans/2026-12-25-phase-3a-hybrid-retrieval.md`.

## Kết luận

- **Recall@5 tăng từ 0,932 lên 0,959** (137 lên 141 trên 147 câu), MRR từ 0,799 lên 0,839. Thêm được 4 câu,
  không mất câu nào.
- **Câu hỏi gõ không dấu: Recall@5 từ 0,320 lên 0,816.**
- Mỗi câu chậm thêm khoảng 17 ms (p50) và 64 ms (p95).
- Phần từ chối không đổi: 0/33 câu không có đáp án bị từ chối trước khi gọi mô hình. Đó là việc của Phase 3b.

## Mục tiêu

- Tìm đúng đoạn hơn khi câu hỏi có từ chính xác như số điều luật, mã biểu mẫu, tên riêng.
- Người gõ không dấu cũng tìm được.
- Không đổi prompt, API, web, không ingest lại tài liệu.

## Implementation

- `retrieval/hybrid.py`: BM25 trên từng âm tiết viết thường có dấu, và trộn hai danh sách bằng Reciprocal
  Rank Fusion (k = 60, mỗi bên 30 đoạn, giữ 12).
- `ChromaVectorStore.sparse_search`: tạo index BM25 theo từng tổ chức từ chữ đã lưu trong Chroma ở lần hỏi
  đầu tiên, giữ trong bộ nhớ cho 8 tổ chức gần nhất, bỏ đi mỗi khi tổ chức đó có vector được ghi hoặc xóa.
  Nhiều người hỏi cùng lúc thì dùng chung một lần tạo.
- Câu hỏi không có dấu, và có từ chỉ xuất hiện trong nội dung tài liệu sau khi bỏ dấu, được so với bản không
  dấu. Tên file không được tính, vì người ta hay đặt tên file không dấu.
- Luật từ chối giữ nguyên: đoạn gần nghĩa nhất dưới 0,80 thì từ chối.
- Bỏ `sentence-transformers` khỏi `ai/pyproject.toml`: không có code nào dùng, và nó kéo theo PyTorch.
- Khác plan hai điểm:
  - `run_eval.py` làm nóng mỗi tổ chức bằng một câu hỏi thật. Chữ "warm-up" chỉ đạt 0,791 nên bị từ chối
    trước khi tạo index, và thời gian tạo index sẽ bị tính vào câu đầu tiên.
  - "Không có dấu" được hiểu là không có dấu tiếng Việt, thay vì chỉ gồm ký tự ASCII, vì điện thoại hay gõ
    dấu ngoặc cong.

## Kết quả

180 câu, 6 tổ chức, cùng một index (21 tài liệu, 2.806 trang), 147 câu có đáp án. 0 rò rỉ giữa các tổ chức ở
mọi lần chạy.

### Câu hỏi như đã viết

| | Chỉ theo nghĩa | Kết hợp |
|---|---|---|
| Recall@5 | 0,932 | **0,959** |
| MRR | 0,799 | **0,839** |
| Đoạn đầu tiên thuộc sai tài liệu | 0,034 | 0,020 |
| Từ chối nhầm | 0 | 0 |
| p50 / p95 | 36 / 58 ms | 53 / 121 ms |

| Recall@5 | t1 | t2 | t3 | t4 | t5 | t6 |
|---|---|---|---|---|---|---|
| Chỉ theo nghĩa | 0,938 | 1,000 | 0,969 | 1,000 | 0,765 | 0,824 |
| Kết hợp | 0,969 | 1,000 | 1,000 | 1,000 | 0,824 | 0,882 |

- Bốn câu tìm thêm được: `t1-a08`, `t3-a13`, `t5-c02`, `t6-a12`. McNemar p = 0,125, nên đây là bằng chứng vừa
  phải, chưa chắc chắn.
- Đoạn đúng nằm trong 12 đoạn đầu ở 147/147 câu. Reranker của Phase 3b có thể đưa nó lên cao hơn.
- MRR của t2 giảm nhẹ, từ 0,873 xuống 0,859.
- Đo lại sau khi sửa lỗi của lần review: mọi số về chất lượng giữ nguyên, trừ MRR dao động 0,839–0,840. Chroma
  tìm gần đúng nên đôi khi bỏ sót một đoạn, và một câu (`t6-a10`) có thứ tự khác nhau giữa các lần chạy.
- Thời gian ở bảng trên đo lúc máy rảnh. Khi máy đang mở trình duyệt, cùng bản đo ra 79 / 313 ms.

### Cùng câu hỏi, bỏ hết dấu

| | Chỉ theo nghĩa (bản thử) | Kết hợp |
|---|---|---|
| Recall@5 | 0,320 | **0,816** |
| MRR | 0,269 | 0,567 |
| Từ chối nhầm | không đo | 1/147 (t4) |

- Luật nhận diện chạy ở 155/155 câu tiếng Việt bỏ dấu, 0/25 câu tiếng Anh và 0/180 câu như đã viết.
- Câu không dấu vẫn kém câu có dấu: đoạn đầu tiên thuộc sai tài liệu ở 18,4% số câu, và 30,3% ở nhóm câu dễ
  nhầm. Hai số này vượt ngưỡng cảnh báo D4 (10% và 20%).

### Câu hỏi đầu tiên của một tổ chức

Tạo index mất 0,8 giây cho tổ chức lớn nhất (3.736 đoạn) và khoảng 0,1 giây cho tổ chức nhỏ. Câu không dấu đầu
tiên cần thêm tối đa 1,1 giây.

### Hỏi thật trên dữ liệu dev

"Điều 232 quy định mức phạt nào khi khai thác trái phép rừng đặc dụng?", gõ có dấu và không dấu: cả hai đều
trả lời đúng mức phạt và dẫn trang 33. Đoạn được dẫn trùng với chữ lưu trong PostgreSQL mà trình đọc tài liệu
dùng. Lần này gọi thẳng pipeline, không qua trình duyệt.

## Kiểm tra

- Test của `ai` (193), `evals` (64), API (128) đều qua, Ruff sạch ở các file đã sửa.
- Một lần review độc lập xác nhận phần cách ly tổ chức, và tìm ra hai lỗi đã sửa kèm test: tên file không dấu làm
  câu không dấu không được nhận ra; năm người hỏi cùng lúc tạo năm index (khoảng 305 MB).
- Làm hỏng có chủ ý năm chỗ trong phần giữ index (không bỏ index khi ghi, giữ index cũ, bỏ lọc tổ chức, không
  giới hạn số lượng, không dùng lại): test bắt được cả năm.

## Rủi ro còn lại

- Chưa đo lại câu trả lời của mô hình trên cả bộ câu hỏi. Đoạn gửi cho mô hình đã thay đổi, nên Phase 3b đo lại.
- Bộ nhớ: một tổ chức lớn (3.700 đoạn) tốn khoảng 50 MB, 85 MB nếu có câu không dấu. Tám tổ chức cỡ đó cần
  khoảng 680 MB (suy ra, chưa đo).
- Câu không dấu chỉ gồm những âm tiết mà tài liệu cũng có chỗ viết không dấu thì không được nhận ra, ví dụ
  "do thi hoa viet nam".
- Bộ câu hỏi do dự án tự viết và có thể dùng lại từ của tài liệu, điều này có lợi cho BM25.
- Câu hỏi đầu tiên sau khi khởi động lại hoặc sau khi tải tài liệu lên chậm hơn khoảng 1 giây.
- Câu tiếng Anh trong tổ chức chỉ có tài liệu tiếng Việt có thể bị xem là câu không dấu.
- Câu không dấu vẫn có thể bị từ chối nhầm vì ngưỡng 0,80 theo nghĩa. Phase 3b bỏ ngưỡng này.

## Quyết định tiếp theo

- Phase 3b: reranker và từ chối theo điểm của reranker.
