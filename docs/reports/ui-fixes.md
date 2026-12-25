# Báo cáo: sửa lỗi giao diện sau đợt audit 24/12/2026

Cập nhật: 2026-12-25. Trạng thái: code xong trên bốn nhánh nối tiếp nhau, đã chạy thử với API và Groq
thật, chưa push.

Plan: `docs/superpowers/plans/2026-12-24-ui-fixes.md`. Số mục dưới đây là số trong báo cáo audit (lưu cục
bộ, không nằm trong git).

## Kết luận

- **22/22 mục trong phạm vi đã sửa** (mục 1–21 và 24), gồm cả hai lỗi P0: câu hỏi biến mất khi gửi lỗi, và
  đổi tên cuộc trò chuyện luôn báo lỗi 500.
- Mỗi lỗi có test. Trước đợt này dự án chưa có test trình duyệt nào; giờ có 66 test và
  đã thêm vào CI (CI chưa chạy lần nào vì chưa push).
- Đi hết luồng thật từ đăng ký đến đổi mật khẩu: 18/18 bước đạt.

## Mục tiêu

- Không làm mất nội dung người dùng vừa nhập, và luôn nói rõ chuyện gì đang xảy ra, bằng tiếng Việt.
- Dùng được ở 375, 768 và 1440 px, bằng chuột, bàn phím hoặc cảm ứng.
- Không migration, không thêm dependency lúc chạy, không đổi ranh giới tổ chức.

## Đã làm

| Nhánh | Nội dung |
|---|---|
| `fix/ui-foundation` | Test trình duyệt, quy tắc font chung, lỗi tiếng Việt ở web và API, hết phiên thì về đăng nhập rồi quay lại trang cũ |
| `fix/ui-chat` | Luồng gửi câu hỏi, đổi tên và tiêu đề, câu trả lời giữ dòng, lịch sử trên máy tính bảng |
| `fix/ui-documents` | Tiến trình tải lên, trạng thái tự cập nhật, bố cục bảng và thẻ, trang mã mời |
| `fix/ui-auth-landing` | Trang đăng nhập, demo tĩnh ở trang chủ, menu dùng bằng bàn phím |

So với `main`, mã nguồn ứng dụng thêm 585 và bớt 799 dòng.

## Kết quả từng mục

| # | Vấn đề | Trước | Sau |
|---|---|---|---|
| 1 | Gửi câu hỏi lỗi | Câu hỏi mất, lỗi nằm ngoài khung nhìn | Câu hỏi về lại ô nhập, lỗi ngay trên ô nhập |
| 2 | Đổi tên cuộc trò chuyện | Lỗi 500 ở mọi lần | Đổi được, còn nguyên sau khi tải lại trang |
| 3 | Trạng thái tài liệu | Kẹt ở "Đang xử lý" tới khi rời trang | Tự thành "Sẵn sàng" (4 giây với PDF 3 trang) |
| 4 | Nút Xóa trong kho tài liệu | Khuất từ 1366 px trở xuống | Hiện đủ ở 375, 768, 1024, 1280, 1366 và 1440 px, kể cả tên tệp 130 ký tự |
| 5 | Trang mã mời | Rộng 949 px trên màn hình 768, 486 px trên màn hình 375 | Vừa đúng màn hình |
| 6 | Danh sách trong câu trả lời | Dồn thành một đoạn | Giữ từng dòng |
| 7 | Thông báo lỗi | "Failed to fetch", "Authentication required" | Tiếng Việt, hiện trong hộp thoại nếu lỗi xảy ra ở đó |
| 8 | Đổi hoặc đặt lại mật khẩu | Không xác nhận | Có thông báo ở trang đăng nhập |
| 9 | Đã đăng nhập mà mở `/auth` | Phải đăng nhập lại | Vào thẳng ứng dụng |
| 10 | Demo ở trang chủ | Vỡ chữ, cướp con trỏ bàn phím sau 5,8 giây | Tĩnh, bốn bước bấm được |
| 11 | Chat ở 768 px | Khung chat bắt đầu ở y = 917 | Lịch sử nằm sau nút "Lịch sử (n)" |
| 12 | Bàn phím và cảm ứng | Menu không nhận focus, nút sao chép ẩn | Mũi tên, Home, End, Tab, Escape đều chạy; nút sao chép luôn hiện |
| 13 | Kho trống | "Không tìm thấy tài liệu" | Hướng dẫn theo vai trò, ở cả kho và chat |
| 14 | Cỡ chữ của nút và ô chọn | Luôn 16 px | Đúng cỡ đã khai báo |
| 15 | Chuyển hội thoại khi đang chờ | Bị kéo về hội thoại cũ | Ở yên, hội thoại khác vẫn soạn được |
| 16 | Tiêu đề hội thoại | Đổi theo câu hỏi cuối | Giữ câu hỏi đầu hoặc tên đã đặt |
| 17 | Câu trả lời không có nguồn | Không bao giờ hiện | Có gợi ý bước tiếp theo |
| 18 | Liên kết ở trang chủ | Ba chỗ dẫn sai | Dẫn đúng chỗ |
| 19 | Nội dung về mã mời | Mâu thuẫn nhau | Thống nhất với cách mã hoạt động |
| 20 | Tệp dưới 50 KB | "0 MB" | "39 KB" |
| 21 | Thả nhiều tệp | Lặng lẽ nhận tệp đầu | Từ chối và nói rõ |
| 24 | Ô nhập ở form đăng ký | Thiếu `autocomplete` và mô tả lỗi | Đủ |

## Bằng chứng

- Web: ESLint, TypeScript và build sạch, 17 unit test, 66 test trình duyệt đạt. Chạy lặp toàn bộ ba lần không có test
  chập chờn.
- API: 128 test đạt, Ruff và `alembic check` sạch.
- So ảnh trước và sau của từng nhánh ở 375, 768 và 1440 px: không có thay đổi nào ngoài plan và các chỗ nêu ở mục dưới.
- Chạy thật với một tổ chức tạm trong database riêng: đăng ký, tải PDF, hỏi một danh sách, mở nguồn, đổi
  tên, tắt API rồi gửi lại, mời thành viên ở 375 px, đổi mật khẩu, đăng xuất. Thành viên mới không thấy
  hội thoại của quản trị viên.
- Một reviewer độc lập đọc toàn bộ thay đổi: 0 lỗi nghiêm trọng, 5 lỗi quan trọng, 7 lỗi nhẹ. Đã sửa cả 5
  lỗi quan trọng và 5 lỗi nhẹ, mỗi lỗi có test tái hiện trước khi sửa. Phần sửa nằm ở nhánh cuối.

## Chỗ làm khác plan

- **Thứ tự hội thoại:** mỗi câu hỏi cập nhật thời gian dùng cuối. Nếu không, khi tiêu đề thôi đổi thì hội
  thoại vừa dùng không còn lên đầu danh sách.
- **Trạng thái tài liệu:** chỉ bỏ phản hồi cũ hơn cái đang hiện. Quy tắc trong plan sẽ bỏ mọi phản hồi khi
  mạng chậm hơn 3 giây.
- **Trang đăng nhập:** nút gửi bị khóa tới khi kiểm tra xong phiên cũ, để hai tài khoản không trộn vào nhau.
- **Đăng xuất khi mất mạng:** trang đăng nhập nói rõ phiên vẫn còn mở trên thiết bị. Trước đó việc này xảy
  ra trong im lặng, rủi ro trên máy dùng chung.
- **Tab thành viên và menu trang chủ:** dùng dạng thẻ dưới 1280 px và menu ba gạch dưới 1024 px, vì bản đầy
  đủ không vừa.

## Rủi ro còn lại

- **Thứ tự hỏi và đáp không được bảo đảm.** Câu hỏi và câu trả lời của nó luôn có cùng `created_at` (đo
  được 3/3), mà API chỉ sắp theo cột này. Chưa thấy hiện sai, nhưng PostgreSQL không hứa thứ tự. Sửa bằng
  một tiêu chí sắp xếp phụ.
- `npm audit` có 14 cảnh báo từ trước đợt này, nặng nhất ở `vite` và `react-router-dom`.
- Nếu mất mạng đúng lúc câu trả lời đã được lưu, gửi lại sẽ tạo câu hỏi trùng.
- Hai lỗi nhẹ để lại: xóa cuộc trò chuyện đang chờ trả lời thì hộp thoại khóa tới khi trả lời xong; xóa tài
  liệu lỗi rồi thử lại được thì thông báo đỏ cũ còn nằm cạnh thông báo xanh.
- Ở 375 px nút Gửi tràn mép khung chat vài pixel, có từ trước.
- Chưa thử trên Firefox, Safari, điện thoại thật và trình đọc màn hình.

## Quyết định tiếp theo

1. Merge bốn nhánh theo đúng thứ tự trong bảng trên, vì nhánh sau tách từ nhánh trước.
2. Chốt plan thứ hai: thiết kế lại trang chủ, trang đăng nhập và khung ứng dụng; độ tương phản màu; mục 22,
   23, 25 và nhóm P3; CSS không còn dùng.
3. Sửa thứ tự tin nhắn và nâng cấp các gói có cảnh báo bảo mật trước khi phát hành.
