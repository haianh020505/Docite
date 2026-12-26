# Báo cáo: nâng chất lượng giao diện sau đợt audit 26/12/2026

Cập nhật: 2026-12-26. Trạng thái: code xong trên ba nhánh nối tiếp nhau, chưa push. Trang đăng nhập và
khung ứng dụng mới chưa được chủ dự án duyệt bằng mắt.

Plan: `docs/superpowers/plans/2026-12-26-ui-quality.md`.

## Kết luận

**Điểm 15/20 (mức Tốt), trước là 13/20. Chưa đạt đích 18.** Điểm do một agent độc lập chấm, không được cho
biết điểm cũ và đích.

| Mục | Trước | Sau | Lý do |
|---|---|---|---|
| Trợ năng | 3 | 3 | Còn ba lỗi mức AA hẹp và vài chỗ mất focus |
| Hiệu năng | 3 | 3 | Chat gọi một yêu cầu cho mỗi cuộc trò chuyện khi mở |
| Màu và token | 3 | 3 | Còn vài màu và bo góc viết cứng |
| Điện thoại | 2 | 3 | Không tràn từ 320 px; trang chủ vỡ khi phóng riêng cỡ chữ 200% |
| Nhất quán | 2 | 3 | Mạch lạc, đúng sản phẩm; còn trạng thái "trống" sai lúc đang tải |

Dấu hiệu "AI slop": trang chủ không, đăng nhập không đến nhẹ, ứng dụng nhẹ. Trước là đăng nhập rõ, ứng dụng vừa.


- 11 lỗi của đợt audit đã xử lý, cộng thêm các lỗi tìm ra trong lúc làm.
- Trang đăng nhập cho xem một câu trả lời thật và đoạn nguồn trên trang PDF thật, thay cho khẩu hiệu và ba
  ô icon.
- Trong ứng dụng, mỗi thông tin chỉ hiện một lần. Ứng dụng dùng chung phông với trang chủ, một thang cỡ chữ.

## Mục tiêu

- Sửa lỗi hiển thị và lỗi trợ năng, bỏ dấu hiệu "giao diện mẫu" ở trang đăng nhập và ứng dụng.
- Không đổi API, không migration, không thêm thư viện, không đổi hình thức trang chủ.

## Đã làm

| Nhánh | Nội dung |
|---|---|
| `fix/ui-defects` | Nút "Gửi" không tràn từ 320 px, chữ đạt tương phản 4,5:1, mỗi trang một tiêu đề, vùng bấm 44 px trên màn cảm ứng, số thập phân kiểu Việt, `robots.txt` |
| `feat/sign-in-source` | Be Vietnam Pro cho cả sản phẩm, trang đăng nhập mới, trang không xê dịch khi phông tới muộn |
| `feat/app-declutter` | Bỏ thanh trên ở máy tính, nút tài khoản ở cuối thanh bên, khung chat đầy cửa sổ, câu chữ mới, một thang cỡ chữ, bề mặt phẳng |

## Kiểm chứng

| | Trước | Sau |
|---|---|---|
| Test trình duyệt (Chromium) | 99 | 146, đều đạt |
| Lỗi axe (WCAG A, AA), 27 màn × 4 bề rộng | 2 loại, ở thẻ thành viên đã vô hiệu hóa | 0 |
| Cảnh báo của bộ dò mỗi màn ứng dụng | 3 đến 15 | 0 đến 3 |
| Tương phản chữ gợi ý | 3,2:1 | 5,3:1 |
| Xê dịch bố cục khi phông tới muộn, trang đăng nhập, 32 tình huống | cao nhất 0,234 | cao nhất 0,003 |
| Lighthouse di động, trang đăng nhập, 5 lần | 100 | 100 |
| Lighthouse di động, trang chủ, 7 lần xen kẽ | 96 đến 100, trung vị 98 | 95 đến 99, trung vị 96, không khác biệt đo được |
| Lighthouse SEO | 91 | 100 |

- Mỗi lỗi có test hỏng trước khi sửa.
- Một người review độc lập đọc cả ba nhánh: 0 lỗi nghiêm trọng, 2 lỗi quan trọng và 6 lỗi nhỏ, đều đã sửa.
- Bộ test đã chạy trên Firefox và WebKit của Playwright. WebKit làm lộ một lỗi thật (ảnh trang nguồn không
  tải trên Safari), đã sửa. Còn một test chập chờn trên WebKit: danh sách tài liệu được hỏi thêm một lần với
  đồng hồ giả. Đoạn code đó có từ trước và không ảnh hưởng người dùng.

## Quyết định đáng nhớ

- **Không tách code theo trang.** Lần thử đầu cho thấy trang chủ nhanh hơn, nhưng đo lại 5 lần mỗi bản khi
  máy rảnh thì trung vị bằng nhau (95 và 95). Chữ hiện sớm hơn khoảng 150 ms, đổi lại có thêm một kiểu hỏng
  khi đưa bản mới lên. Theo mốc đặt trước, phần này bị bỏ.
- **Nguyên nhân xê dịch bố cục** là chữ xuống dòng khác đi khi phông web thay phông tạm. Phông tạm giờ có bề
  rộng khớp với Be Vietnam Pro, và bề rộng khối chữ không còn tính bằng `ch`.
- **Nhãn "Đang xử lý"** trước đây nhấp nháy mờ tới mức khó đọc. Giờ chỉ chấm tròn nhấp nháy.

## Rủi ro và việc còn lại

- Chưa thử trên điện thoại thật và chưa nghe thử bằng trình đọc màn hình.
- Android và Linux không có Arial thì dùng phông hệ thống làm phông tạm. Trên điện thoại bố cục vẫn đứng yên.
- Chữ số của Be Vietnam Pro không đều bề rộng, nên số trong bảng không thẳng cột tuyệt đối.
- Các màn ứng dụng được kiểm với API giả. Chưa đi hết luồng với API thật sau đợt này.

Phần thiếu để lên 18 (agent chấm điểm đã xác nhận trên giao diện đang chạy, trừ mục ghi khác):

1. Dưới 1024 px, phím Tab đi vào phần nằm sau trình đọc tài liệu (WCAG 2.4.11).
2. Viền ô nhập chỉ đạt 1,59:1, chuẩn là 3:1 (WCAG 1.4.11).
3. Viền focus ở trang đăng nhập chỉ đạt 1,89:1 (WCAG 1.4.11).
4. Lúc đang tải hoặc tải lỗi, màn Thành viên và lịch sử chat báo "Chưa có…".
5. Focus rơi về đầu trang sau vài thao tác: quên mật khẩu, đăng nhập sai, xóa tài liệu hoặc cuộc trò chuyện.
6. Câu trả lời mới không được đọc lên cho người dùng trình đọc màn hình.
7. Mất mạng lúc mở ứng dụng thì về trang đăng nhập mà không có lời giải thích.
8. Ô hỏi chỉ một dòng dù cho phép 2.000 ký tự.
9. Mở chat với 60 cuộc trò chuyện thì gọi 60 yêu cầu.
10. Trang chủ tràn ngang khi chỉ phóng cỡ chữ 200% (phóng trang bằng trình duyệt thì ổn).

## Quyết định tiếp theo

- Có làm tiếp mười mục trên để lên 18 hay không.
- Chủ dự án duyệt trang đăng nhập và khung ứng dụng mới.
- Push ba nhánh và mở ba PR theo thứ tự trên.
