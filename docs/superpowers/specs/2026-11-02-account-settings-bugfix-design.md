# Account Settings and Password OTP Design

**Date:** 2026-11-02

## Intent

- Khi lưu tên hiển thị, header/account menu phải nhận tên mới ngay mà không cần reload hoặc đổi route.
- Khi người dùng đã đăng nhập đổi mật khẩu, hệ thống phải kiểm tra mật khẩu hiện tại, gửi OTP 6 số tới email tài khoản, rồi chỉ ghi mật khẩu mới sau khi OTP hợp lệ.
- OTP development/local cố định là `123456` để demo; môi trường khác vẫn sinh OTP ngẫu nhiên.

## Scope and success criteria

- `updateProfile` phát một event nội bộ sau khi session module-level được cập nhật; `AppShell` nhận event và render session mới.
- Authenticated change-password có hai bước:
  1. API xác minh `current_password` và `new_password`/confirmation, tạo một `PasswordResetToken` mới cho đúng user và gửi OTP qua `send_password_reset_email`.
  2. API xác minh OTP của token thuộc đúng user đang đăng nhập, rồi hash/commit password mới và revoke toàn bộ refresh token.
- OTP hết hạn, giới hạn số lần thử và hash OTP tiếp tục dùng cơ chế hiện có.
- Sau khi đổi thành công, frontend xóa session và chuyển về `/auth` như hiện tại.
- Không thay đổi tenant boundary, JWT claims, password hashing primitive hoặc cơ chế refresh-token revocation.

## Non-goals

- Không refactor auth state sang Context/Provider.
- Không tạo bảng OTP, email provider hoặc dependency mới.
- Không dùng flow public forgot-password để hoàn tất authenticated change-password; OTP phải được bind với `current_user` ở backend.
- Không đổi UI ngoài việc thêm trạng thái/ô nhập OTP cần thiết cho hai bước đổi mật khẩu.
- Không thay đổi hành vi forgot-password hiện có ngoài việc dùng chung helper nếu việc tách helper giúp tránh trùng logic.

## Approaches

### A — Tái sử dụng token/email/OTP primitives hiện có (đã chọn)

Dùng lại `PasswordResetToken`, OTP demo/random, hash OTP, expiry, failed-attempt limit và `send_password_reset_email`. Thêm một authenticated request-OTP bước đầu và một bước verify/complete được ràng buộc trực tiếp bởi JWT `current_user`; token được truy vấn theo `user_id`, không theo email do client gửi. Đây là thay đổi nhỏ nhất vẫn giữ được ranh giới bảo mật và không biến reset-password công khai thành cơ chế đổi mật khẩu đã xác thực.

### B — Tạo bảng/trạng thái OTP riêng cho change-password

Tách mục đích dữ liệu rõ hơn nhưng tạo thêm model, migration, helper, email flow và test trùng lặp. Không phù hợp với yêu cầu tái sử dụng flow hiện có và làm tăng bề mặt cần bảo trì.

### C — Gọi trực tiếp public forgot-password rồi dùng recovery proof

Có thể tái sử dụng nhiều endpoint hơn nhưng không biểu đạt rõ authenticated intent, dễ trộn token reset với token đổi mật khẩu và khiến binding với JWT khó kiểm tra. Không chọn.

## Implementation decisions

- Backend sẽ giữ `PasswordResetToken` làm nơi lưu OTP; nếu cần phân biệt mục đích, thêm trường mục đích tối thiểu trên chính bảng này hoặc ràng buộc bằng endpoint/query theo user, không tạo bảng mới.
- Request OTP phải kiểm tra current password và xác nhận mật khẩu mới trước khi tạo token hoặc gửi email. Password mới chỉ được truyền lại trong bước hoàn tất qua HTTPS và không được lưu plaintext trong database/log.
- Mọi truy vấn token của authenticated flow phải chứa `PasswordResetToken.user_id == authenticated_user.id` và khóa bản ghi khi verify/complete để chống dùng nhầm token hoặc race.
- Khi OTP sai, tăng `failed_attempts`; khi hết hạn hoặc vượt giới hạn, từ chối như flow forgot-password hiện tại. Không phát lộ thông tin về user khác.
- Nếu gửi email thất bại theo chính sách hiện tại, giữ cách xử lý hiện có và báo kết quả không chứa secret; không log OTP.
- Frontend giữ các field mật khẩu hiện tại, mới, xác nhận; sau bước request thành công hiển thị field OTP và nút hoàn tất. Cho phép báo lỗi và thử lại trong cùng trang mà không làm mất session.

## Verification

- API integration tests chứng minh: current password sai không tạo OTP; OTP local là `123456`; OTP sai/hết hạn/quá số lần thử bị từ chối; OTP đúng mới đổi được password; token của user khác không dùng được; password cũ bị từ chối, password mới đăng nhập được và refresh token cũ bị revoke.
- Frontend checks: lint, TypeScript check và production build.
- Desktop browser: lưu tên và quan sát header đổi ngay; nhập mật khẩu hiện tại/mới, nhận trạng thái OTP, nhập `123456` ở development, bị redirect về `/auth`; xác nhận đăng nhập bằng mật khẩu mới.
- Không in password, OTP, hash, cookie hoặc secret cấu hình trong test output/report.

## Risks

- Nếu frontend và API đang trỏ tới database khác với môi trường test, kết quả thủ công có thể không khớp test; cần đối chiếu cấu hình không in secret.
- SMTP chưa cấu hình ở local có thể khiến email không gửi thật; flow demo vẫn phải dùng OTP `123456` theo cấu hình development và test phải mock/suppress delivery như flow hiện tại.
