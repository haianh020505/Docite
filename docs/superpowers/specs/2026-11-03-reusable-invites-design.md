# Mã mời Member dùng chung và xem lại mã

## Quyết định đã thống nhất
- Mã Member mới dùng nhiều lần, hết hạn sau 7 ngày; có số lượt đăng ký thành công và thu hồi.
- Mã Admin vẫn dùng một lần, hết hạn sau 7 ngày.
- Admin cùng tổ chức có thể xem/ẩn và copy mã còn hoạt động. Copy không bắt buộc hiện mã.
- Không thêm email invitation, giới hạn lượt dùng hay gia hạn.

## Phương án
Đã cân nhắc mã một lần, mã dùng chung và mời theo email. Người dùng chọn mã dùng chung cho Member để mời hàng loạt; giữ một lần cho Admin để giới hạn cấp quyền quản trị.

## Chi tiết triển khai
- Giữ `code_hash` để tra mã khi đăng ký. Thêm `code_ciphertext` (Fernet), `is_reusable`, `use_count`.
- Khóa riêng `INVITE_ENCRYPTION_KEY`, không dùng khóa JWT, không tự sinh mỗi lần khởi động. Thiếu khóa thì từ chối tạo/xem mã với lỗi rõ ràng; các chức năng khác vẫn chạy.
- Danh sách chỉ trả metadata và `code_available`. Endpoint admin `GET /v1/members/invites/{id}/code` kiểm tra tenant, trạng thái, thời hạn trước khi giải mã; response `Cache-Control: no-store`.
- Claim bằng atomic UPDATE trong transaction tạo user: cộng lượt dùng; mã một lần chuyển `used`, mã dùng chung giữ `active`. Thu hồi/hết hạn không được ghi đè trạng thái bởi request cũ.
- Mã cũ giữ một lần, không thể xem lại; backfill số lượt thành 1 khi đã dùng. Không kích hoạt lại các mã cũ đã dùng/thu hồi/hết hạn.
- Mã không còn hoạt động không có nút xem/copy. UI mặc định che, dùng Eye/EyeOff/Copy hiện có; có feedback sao chép và fallback thủ công. Kiểm tra lại server mỗi lần xem/copy; không lưu mã vào localStorage.
- Giữ bố cục desktop/mobile hiện tại, thêm số người tham gia và mô tả nhiều lần/một lần.

## Kiểm chứng
Kiểm thử Member nhiều lượt (kể cả đồng thời), Admin chỉ một lượt, email trùng không tăng số lượt, hết hạn/thu hồi, quyền Member/khác tenant, ciphertext và mã cũ; build/lint frontend và thao tác browser desktop/mobile.

## Giới hạn
Mã dùng chung có thể được chuyển tiếp. Không xác minh người đăng ký là nhân viên. Mất khóa mã hóa làm mã không xem lại được; hash vẫn cho phép dùng bản mã đã chia sẻ đến khi hết hạn/thu hồi.
