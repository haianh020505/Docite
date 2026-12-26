# Báo cáo: nâng chất lượng giao diện sau đợt audit 26/12/2026

Cập nhật: 2026-12-26. Trạng thái: code xong trên bốn nhánh nối tiếp nhau, chưa push. Trang đăng nhập và
khung ứng dụng mới chưa được chủ dự án duyệt bằng mắt.

Plan: `docs/superpowers/plans/2026-12-26-ui-quality.md`.

## Kết luận

**Điểm độc lập gần nhất là 16/20 (mức Tốt), trước khi làm là 13/20. Chưa đạt đích 18.** Ba agent khác nhau
chấm ở ba thời điểm. Không agent nào được cho biết điểm cũ và đích. Các lỗi của lần chấm cuối đã sửa sau đó
nhưng chưa chấm lại.

| Mục | Ban đầu | Lần 1 | Lần 2 | Lần 3 |
|---|---|---|---|---|
| Trợ năng | 3 | 3 | 3 | 3 |
| Hiệu năng | 3 | 3 | 4 | 4 |
| Màu và token | 3 | 3 | 3 | 3 |
| Điện thoại | 2 | 3 | 4 | 3 |
| Nhất quán | 2 | 3 | 3 | 3 |
| **Tổng** | **13** | **15** | **17** | **16** |

Lần 3 thấp hơn lần 2 dù mã đã sửa thêm. Người chấm khác nhau cho kết quả lệch nhau 1 đến 2 điểm, vì mỗi
người tìm ra một nhóm lỗi khác. Vì vậy không chấm lại nhiều lần cho tới khi gặp số đẹp.

Dấu hiệu "AI slop": trang chủ không, đăng nhập không, ứng dụng nhẹ. Trước là đăng nhập rõ, ứng dụng vừa.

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
| `fix/ui-audit-round-2` | Mười điểm còn thiếu của lần chấm 1 và các lỗi của lần 2, lần 3: focus không bị mất hay bị che, viền ô đạt 3:1, trạng thái đang tải đúng, câu trả lời được đọc cho trình đọc màn hình, ô hỏi nhiều dòng, mở chat chỉ tải cuộc đang xem, mất mạng thì có nút "Thử lại", tên dài và cỡ chữ lớn không làm vỡ trang |

## Kiểm chứng

| | Trước | Sau |
|---|---|---|
| Test trình duyệt (Chromium) | 99 | 193, đều đạt |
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

Chưa xử lý, có chủ ý: mọi trang nằm trong một file JavaScript 122 KB nén (đã đo, tách ra không tăng điểm), và
Safari cùng Firefox chỉ thử bằng công cụ, chưa thử trên máy thật.

## Quyết định tiếp theo

- Chủ dự án duyệt trang đăng nhập và khung ứng dụng mới.
- Push bốn nhánh và mở bốn PR theo thứ tự trên.
