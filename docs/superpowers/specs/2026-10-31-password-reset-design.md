# Thiết kế: Đặt lại mật khẩu qua email

## Ý định
Bổ sung luồng “Quên mật khẩu” production-ready cho Docite, để người dùng có thể yêu cầu một liên kết đặt lại mật khẩu qua email mà không làm lộ sự tồn tại của tài khoản, reset token hoặc mật khẩu.

## Mục tiêu
- Thêm form yêu cầu đặt lại mật khẩu tại frontend.
- Gửi email chứa liên kết reset có thời hạn và chỉ dùng một lần.
- Cho phép người dùng xác minh token và đặt mật khẩu mới.
- Lưu hash của reset token trong database, không lưu token plaintext.
- Thu hồi toàn bộ refresh token hiện có sau khi đổi mật khẩu thành công.
- Giữ thông báo giống nhau cho email tồn tại và email không tồn tại.
- Bổ sung kiểm thử cho các trường hợp thành công và thất bại quan trọng.

## Không làm
- Không thêm OAuth, passkey hoặc xác thực đa yếu tố.
- Không thay đổi đăng ký tenant, đăng ký bằng invite hoặc JWT access-token contract hiện tại.
- Không hiển thị token trong API response.
- Không dùng localStorage cho reset token.
- Không tạo chế độ local trả token về frontend; môi trường local vẫn đi qua email adapter/configuration rõ ràng.
- Không thay đổi quy tắc tenant isolation.

## Chống mục tiêu
- Không trả lỗi khác nhau giữa email tồn tại và email không tồn tại.
- Không lưu mật khẩu mới hoặc reset token dạng plaintext.
- Không cho token được dùng nhiều lần.
- Không giữ refresh session cũ sau khi mật khẩu đã được reset.
- Không ghi token, reset URL hoặc mật khẩu vào log.

## Ràng buộc hiện tại
- Backend dùng FastAPI, SQLAlchemy async và Alembic.
- Password hiện được hash bằng helper trong `app.core.security`.
- Refresh token hiện lưu hash và có cơ chế revoke; luồng reset sẽ tái sử dụng pattern này.
- Frontend dùng React Router, API client trong `apps/web/src/lib/auth.ts` và chuỗi giao diện tiếng Việt.
- Cấu hình thật, đặc biệt mật khẩu database và `GROQ_API_KEY`, không được in ra màn hình, log hoặc báo cáo.

## Các hướng đã cân nhắc
1. **Hiển thị reset link/token trong response hoặc log local:** triển khai nhanh nhưng làm lộ credential material và không phù hợp production; loại bỏ.
2. **Lưu reset token plaintext trong database:** đơn giản hơn nhưng database leak sẽ trực tiếp cho phép chiếm quyền; loại bỏ.
3. **Gửi link email với token một lần, database chỉ lưu hash:** được chọn vì đáp ứng production security, phù hợp với refresh-token hashing hiện có và cho phép thay thế email provider qua adapter nhỏ.

## Quyết định sau khi brainstorm
- Chọn SMTP adapter tối giản dùng cấu hình environment variables.
- Không thêm SDK riêng cho SendGrid, Resend hoặc nhà cung cấp cụ thể ở giai đoạn này.
- Local có thể dùng SMTP test server như Mailpit/MailHog khi được cấu hình; production dùng SMTP provider thật bằng cùng adapter.
- Nếu SMTP chưa được cấu hình, không trả token hoặc reset URL trong API response và không ghi chúng vào log. Việc gửi email thật sẽ được báo là chưa khả dụng thay vì hạ tiêu chuẩn bảo mật.
- Thời hạn reset token đề xuất: 30 phút.

## Thiết kế được chọn

### Database
Thêm model `PasswordResetToken` và migration với các trường:
- `id` UUID primary key.
- `user_id` foreign key tới `users`, với hành vi xóa phù hợp schema hiện tại.
- `token_hash` SHA-256, unique và có index.
- `expires_at` timezone-aware.
- `used_at` nullable timezone-aware.
- `created_at` timezone-aware.

Khi tạo yêu cầu mới, các token chưa dùng trước đó của cùng user sẽ được vô hiệu hóa hoặc thay thế để chỉ có một liên kết reset đang hoạt động.

### Backend API
- `POST /v1/auth/forgot-password`
  - Nhận email.
  - Luôn trả phản hồi thành công chung, không tiết lộ email có tồn tại hay không.
  - Với user tồn tại và đang active: tạo token ngẫu nhiên đủ dài, chỉ lưu hash, đặt thời hạn và gửi email.
- `GET /v1/auth/reset-password/verify?token=...`
  - Kiểm tra token tồn tại, chưa dùng, chưa hết hạn và user còn hợp lệ.
  - Không trả thông tin nhạy cảm ngoài trạng thái hợp lệ/không hợp lệ.
- `POST /v1/auth/reset-password`
  - Nhận token, mật khẩu mới và xác nhận mật khẩu ở frontend.
  - Kiểm tra token trong transaction.
  - Hash mật khẩu mới, đánh dấu token đã dùng và revoke toàn bộ refresh token của user.
  - Không phát hành access token tự động; yêu cầu đăng nhập lại.

Reset token được tạo bằng nguồn ngẫu nhiên an toàn của hệ thống. Token nguyên bản chỉ tồn tại trong URL email và không được ghi log.

### Email adapter
Tạo một abstraction nhỏ cho việc gửi email reset, với cấu hình:
- `FRONTEND_URL` hoặc reset URL base.
- SMTP/provider host, port, username, password và sender address.
- Thời hạn token.

Email chỉ chứa link reset và hướng dẫn ngắn. Adapter phải không ghi token hoặc link vào log production. Provider cụ thể được cấu hình qua environment, không hard-code credential.

### Frontend
- Thêm liên kết “Quên mật khẩu?” trên tab đăng nhập.
- Thêm route `/auth/forgot-password` với form email.
- Sau khi submit, luôn hiển thị thông báo chung: nếu email tồn tại, hướng dẫn sẽ được gửi; nếu không, người dùng vẫn nhận cùng thông báo.
- Thêm route `/auth/reset-password?token=...` với form mật khẩu mới và xác nhận mật khẩu.
- Kiểm tra token khi mở trang; hiển thị trạng thái hết hạn/không hợp lệ rõ ràng.
- Sau khi reset thành công, chuyển người dùng về trang đăng nhập và yêu cầu đăng nhập lại.
- Giữ nhãn form, autocomplete, trạng thái loading, lỗi gần trường nhập và hỗ trợ reduced motion hiện có.

### Bảo mật và vận hành
- Thông báo forgot-password không phân biệt email tồn tại.
- Có rate limiting hoặc giới hạn tần suất ở lớp phù hợp trước khi production rollout; nếu chưa có hạ tầng rate limiting, ghi rõ là rủi ro còn lại thay vì giả vờ đã giải quyết.
- Không in `.env`, password database, `GROQ_API_KEY`, token, reset URL hoặc mật khẩu vào log/báo cáo.
- Transaction reset phải bảo đảm token chỉ được dùng một lần khi có các request đồng thời.

## Kiểm thử và bằng chứng
### Backend
- Email không tồn tại vẫn nhận phản hồi chung.
- Email tồn tại tạo token và gọi email adapter.
- Token hợp lệ được verify.
- Token hết hạn bị từ chối.
- Token đã dùng bị từ chối.
- Reset thành công cập nhật password, đánh dấu token đã dùng và revoke refresh token cũ.
- Mật khẩu cũ không đăng nhập được; mật khẩu mới đăng nhập được.
- Kiểm tra migration và `alembic check`.

### Frontend
- Lint.
- Typecheck.
- Production build.
- Kiểm tra route forgot/reset và các trạng thái lỗi/loading nếu có test harness phù hợp.

## Phạm vi file dự kiến
- `apps/api/app/models/password_reset_token.py`
- `apps/api/app/models/__init__.py` và `apps/api/app/db/base.py` nếu cần import metadata.
- `apps/api/app/api/v1/auth.py` hoặc service auth riêng nếu cần giữ route mỏng.
- `apps/api/app/core/config.py` và `.env.example` cho email settings.
- Migration Alembic mới.
- `apps/api/tests/unit/` và `apps/api/tests/integration/test_auth.py`.
- `apps/web/src/App.tsx`.
- `apps/web/src/pages/AuthPage.tsx` hoặc các page auth mới.
- `apps/web/src/lib/auth.ts`.
- `apps/web/src/index.css` chỉ khi cần style cho form mới.

## Việc còn lại cho builder
- Dùng `smtplib`/thư viện chuẩn hoặc dependency đã có để triển khai SMTP sender tối giản; không thêm provider SDK.
- Đặt thời hạn mặc định 30 phút và cho phép override bằng environment variable.
- Chọn tên settings và cấu trúc SMTP theo convention hiện có.
- Giữ route và response tối thiểu, đồng bộ API contract và migration.
- Báo cáo rõ nếu môi trường hiện tại chưa có SMTP provider nên chưa thể kiểm thử gửi email thật.
