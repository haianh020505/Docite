# Báo cáo: làm lại trang chủ

Cập nhật: 2026-12-25. Trạng thái: code xong trên ba nhánh nối tiếp, người dùng đã duyệt giao diện.

Plan: `docs/superpowers/plans/2026-12-25-landing-redesign.md`. Mã F1 đến F123 là mã phát hiện trong bản
critique ngày 2026-12-25 (17/36 điểm, lưu cục bộ).

## Kết luận

- Trang chủ được dựng lại quanh **282 trang PDF thật** vẽ bằng WebGL2, không thêm thư viện. Ở đầu trang,
  những chữ của câu trả lời có trong đoạn nguồn bay ra từ đúng vị trí của chúng trên trang PDF.
- Mọi con số và câu trả lời mẫu lấy từ một lần chạy thật; mọi lời hứa đã đối chiếu với `PRODUCT.md`.
- Lighthouse di động: hiệu năng 95 (trung vị 5 lần, có GPU), khả năng tiếp cận 100.
- Câu mẫu thứ ba và con số 30/33 mô tả hành vi của bản sửa `fix/not-found-answer`, đã merge ở PR #9.

## Mục tiêu

- Người quản trị đang cân nhắc hiểu ngay Docite làm gì, và thấy được câu trả lời dẫn về đúng đoạn nguồn.
- Trang chỉ nói những gì hệ thống làm được, kể cả giới hạn: ai đọc được tài liệu, dữ liệu gửi đi đâu, câu
  trả lời có thể sai, Docite là đồ án môn học.
- Không thêm dependency lúc chạy, không migration, không đổi API.

## Đã làm

| Nhánh | Nội dung |
|---|---|
| `feat/landing-foundation` | Font đặt trong dự án, màu logo thay màu tím, viền focus trên thanh bên tối, xóa mã và CSS thừa |
| `feat/landing-redesign` | Mẫu ghi bằng `capture_landing_samples.py`, ảnh trang bằng `render_landing_pages.py`, trang mới sáu mục |
| `feat/landing-finish` | Người đã đăng nhập không gặp form đăng ký, trang báo địa chỉ không tồn tại, tiêu đề và thẻ Open Graph, sửa sau review |

Bản đầu tiên làm đúng bản nháp trong plan nhưng người dùng thấy đơn điệu và cho đổi toàn bộ. Hiệu ứng nguồn
của bản thứ hai cũng bị trả lại, vì ảnh trang bay ra và tờ giấy hiện sau đó là hai nội dung khác nhau. Bản
hiện tại dùng cùng một ảnh trang từ đầu đến cuối.

## Kết quả đo

| Chỉ số | Trước | Sau | Mục tiêu |
|---|---|---|---|
| Lighthouse di động, hiệu năng (có GPU) | chưa đo | 95, các lần 82 đến 97 | ≥ 90 |
| Lighthouse di động, hiệu năng (không GPU) | chưa đo | 98 (trung vị 3 lần) | ≥ 90 |
| Lighthouse di động, khả năng tiếp cận | chưa đo | 100 | ≥ 95 |
| Lỗi tương phản do bộ quét tìm | 16 phần tử | 0 | 0 |
| Chữ nhỏ nhất ở 375 px | 9 px | 14 px | ≥ 14 px |
| Tràn ngang ở 320, 375 và 1440 px | không | không | không |
| Dữ liệu trang tải trên điện thoại | chưa đo | 665 KB | |
| Tốc độ vẽ trên Intel UHD 620 | | 61 khung hình/giây ở 1440, 1366 và 375 px | |
| `index.css` | 6.003 dòng | 2.943 dòng, thêm `landing.css` khoảng 1.230 dòng | |
| Test trình duyệt | 66 | 98 | |

Điểm hiệu năng dao động theo tải của máy đo, nên chỉ so được khi đo xen kẽ. 100/100 ảnh chụp các màn hình
ứng dụng giữ nguyên so với cuối PR 1.

Số trên trang: 30/33 câu không có đáp án được trả lời là không tìm thấy, 17/17 số trích dẫn đọc tay trỏ
đúng đoạn, 0 đoạn của tổ chức khác qua 180 câu hỏi. Trong câu mẫu về góp vốn, 43/52 chữ nằm nguyên cụm trong
Điều 34. Trùng chữ không chứng minh mô hình đã chép từ đó, nên trang ghi là "chữ in có trong nguồn".

## Khi thiếu điều kiện

- Không có WebGL, không có card đồ họa hoặc ảnh chưa tải: không có đàn giấy, nội dung và trang nguồn vẫn đủ.
- Bật giảm chuyển động: hình đứng yên, chữ hiện sẵn. Trình duyệt thường có nút dừng ở thanh trên.
- Điện thoại: chữ trên ảnh trang quá nhỏ, nên đoạn nguồn được in lại thành trích dẫn bên dưới.

## Review

Một người review độc lập đọc cả nhánh: 0 lỗi nghiêm trọng, 2 lỗi quan trọng, 13 lỗi nhỏ. Lỗi quan trọng trong
mã (điện thoại nhỏ bấm số nguồn thì trang nguồn trống) và 12 lỗi nhỏ đã sửa hoặc đã có quyết định. Lỗi quan
trọng còn lại là thứ tự merge: `fix/not-found-answer` phải vào trước, và đã vào ở PR #9.

## Phát hiện của bản critique

117/123 phát hiện đã sửa hoặc biến mất cùng mục cũ. Còn lại:

| Mã | Tình trạng |
|---|---|
| F20 | Không làm: người dùng chọn không nhắc tới PDF scan |
| F64 | Một phần: còn sáu mục, không lặp ý, nhưng các cảnh cuộn khiến trang vẫn dài khoảng 11.000 px ở 375 px |
| F69 | Một phần: trang chủ đạt; trong ứng dụng, nhãn nguồn và nút "Sao chép" vẫn thấp hơn 44 px |
| F75 | Một phần: nút tạo tổ chức đưa người đã đăng nhập vào ứng dụng; tải lại trang chủ thì thanh trên vẫn hiện như chưa đăng nhập |
| F90 | Tám cỡ chữ, đề nghị là sáu đến bảy; cỡ thứ tám để chữ kiểu sách trông bằng chữ thường |
| F118 | Không làm: ứng dụng giữ Inter |

## Rủi ro còn lại

- Chưa thử trên điện thoại thật, Safari và Firefox.
- Chữ trong ảnh trang bảng số liệu chỉ khoảng 7 px trên máy tính. Người dùng đã biết và giữ câu hỏi này.
- Trên trang, "trang 25" là số thứ tự trong tệp, còn tờ giấy in số 27. Trang ghi rõ "trang 25 của tệp".
- Chưa chấm lại bản critique, nên chưa có điểm để so với 17/36 (mục tiêu 28/36).
- `LandingSource.heading` và các đoạn không được trích vẫn được ghi nhưng không còn hiển thị.

## Quyết định tiếp theo

1. Có chạy lại critique bằng hai agent hay không.
2. Cập nhật con số 30/33 khi Phase 3 đo lại.

## Bổ sung 2026-12-26: đồng bộ màu với ứng dụng

Nhánh `feat/brand-colours`. Người dùng thấy màu trang chủ và màu trong ứng dụng khác nhau, và chọn cobalt kết
hợp aqua trong bốn bảng màu dựng thử.

- Nguyên nhân: đen và xám của ứng dụng còn ngả tím theo giao diện cũ (tông 284 đến 294), trong khi logo và
  trang chủ ở tông 266 đến 268.
- Ba nơi dùng chung biến màu trong `index.css`: cobalt `#12246c` cho nền đậm, aqua `#85ced1` cho nút trên nền
  đậm và mục đang chọn, vàng `#ffe27a` chỉ cho nguồn. Nút trên nền trắng giữ cobalt `#1E3A8A`.
- Trang đăng nhập dùng nền cobalt với thẻ trắng; bỏ nền loang và các chuyển động nền cũ.
- axe trên 27 màn hình ở bốn khổ: hết lỗi tương phản ở thẻ thành viên. Còn chữ cố ý làm mờ của tài khoản bị vô
  hiệu hóa (2,4:1 và 4,2:1), có từ trước.
- Kiểm tra: 99/99 test trình duyệt, 24/24 test đơn vị, lint, kiểu và build đạt.
