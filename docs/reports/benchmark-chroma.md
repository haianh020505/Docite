# Báo cáo: tốc độ Chroma trên laptop

Cập nhật: 2026-12-29. Script: `evals/tools/bench_chroma.py`. Không dùng mạng, không gọi mô hình.

## Kết luận

- **Tìm trong 20.000 đoạn mất khoảng 72 ms (p50) và 96–107 ms (p95).** Với 8.000 đoạn là khoảng 50 ms và 72–99 ms.
- So với cả bước tìm và chấm lại (p50 khoảng 1,2 giây, xem [báo cáo Phase 3b](phase-3b-reranker-refusal.md)), Chroma chỉ
  chiếm một phần nhỏ. Tối ưu Chroma không làm người dùng thấy nhanh hơn.
- **Phần lớn thời gian là do bộ lọc tổ chức**, không phải do so sánh vector. Đây là giá của việc cách ly và phải giữ.
- 0 đoạn của tổ chức khác trong 200 câu tìm ở mỗi cỡ, ở cả bốn lượt.

## Cách đo

- Máy: laptop i5-8250U, 8 GB RAM, Windows 10. Chroma 1.5.9, `PersistentClient`.
- Mỗi cỡ là một collection mới: 4 tổ chức, mỗi tổ chức 20 tài liệu, đoạn 1.000 ký tự, vector ngẫu nhiên 384 chiều.
- 200 câu tìm qua `ChromaVectorStore` của sản phẩm: lọc theo tổ chức và tài liệu, lấy 30 đoạn. Không tính thời gian tạo
  embedding.

## Kết quả

| Tổng số đoạn | Tìm p50 / p95, lượt 3 | Tìm p50 / p95, lượt 4 | Ghi mỗi đoạn, p50, lượt 3 và 4 |
|---|---|---|---|
| 2.000 | 15,3 / 21,6 ms | 13,0 / 20,4 ms | 3,4 và 5,0 ms |
| 8.000 | 52,8 / 98,5 ms | 49,0 / 71,7 ms | 2,6 và 2,4 ms |
| 20.000 | 71,2 / 95,8 ms | 72,4 / 107,2 ms | 2,0 và 2,2 ms |

**Lượt 1 và 2 bị loại**, vì p50 chênh nhau quá mức 30% đã đặt trước:

| Tổng số đoạn | Tìm p50 / p95, lượt 1 | Tìm p50 / p95, lượt 2 |
|---|---|---|
| 2.000 | 10,8 / 22,3 ms | 20,9 / 36,1 ms |
| 8.000 | 39,4 / 63,1 ms | 50,7 / 84,4 ms |
| 20.000 | 108,7 / 222,9 ms | 60,8 / 116,5 ms |

Tổ chức có 5.000 đoạn trong collection 20.000 đoạn **chưa chắc giữ được p95 dưới 100 ms** (95,8 và 107,2 ms). Ở collection
8.000 đoạn thì giữ được.

Index thật của bộ đánh giá có 9.067 đoạn và chiếm 81 MB trên đĩa.

## Điều gì giới hạn thời gian tìm

150 câu trên 20.000 đoạn, bốn cách tìm chạy xen kẽ cho từng câu:

| Cách tìm | p50 / p95 | Nhanh nhất |
|---|---|---|
| Như sản phẩm | 69,6 / 108,6 ms | 48,2 ms |
| Không lấy nội dung đoạn | 65,9 / 104,0 ms | 43,5 ms |
| Chỉ lọc theo tổ chức | 62,4 / 94,0 ms | 40,8 ms |
| Không lọc (chỉ để so sánh) | 8,1 / 11,5 ms | 5,5 ms |

Lọc theo tổ chức chiếm khoảng 54 trong 70 ms. Lọc thêm theo tài liệu tốn khoảng 7 ms.

## Giới hạn của phép đo

- **Máy không rảnh hoàn toàn.** Một chương trình khác tìm tệp trên ổ đĩa suốt thời gian đo và chiếm khoảng một nhân CPU.
  Máy rảnh có thể cho số thấp hơn.
- Tốc độ ghi chưa ổn định ở cỡ 2.000 đoạn (chênh 47%), nên chỉ nên hiểu là khoảng 2–5 ms mỗi đoạn.
- Vector ngẫu nhiên khó tìm hơn văn bản thật. Script chỉ đo tốc độ, không đo chất lượng.
- Mỗi lần chỉ có một câu tìm. Chưa đo nhiều người dùng cùng lúc.

## Quyết định tiếp theo

Không đổi gì. Xem lại nếu tổng số đoạn vượt 20.000 nhiều lần, vì thời gian tìm tăng theo cỡ.
