# Báo cáo Tuần 3 — Authentication và phiên web

Cập nhật: 2026-11-01

## Mục tiêu

- Hoàn thiện registration/login/me/logout/refresh ở API theo API contract.
- Giữ access token trong memory của tab; refresh token chỉ đi qua cookie `httpOnly`.
- Thêm refresh single-flight trong tab và Web Locks giữa các tab khi trình duyệt hỗ trợ.
- Không coi Tuần 3 hoàn thành khi các màn hình dữ liệu vẫn còn dùng mock API.

## Implementation

### API

- JWT access token mang `sub`, `tenant_id`, `role`, `iat`, `exp`.
- Register tạo tenant và admin đầu tiên; email được chuẩn hóa lowercase và có global uniqueness.
- Login dùng thông báo lỗi generic cho sai mật khẩu hoặc user bị vô hiệu hóa.
- Refresh rotate opaque token hash; token cũ bị đánh dấu `used_at` và replay sẽ revoke toàn bộ refresh token của user.
- Cookie refresh có `httpOnly`, `Secure`, `SameSite=Lax`, path `/v1/auth` và lifetime theo settings.
- `get_current_user` chỉ tin Bearer JWT đã verify; tenant context lấy từ claim JWT.

### Web

- Thêm `apps/web/src/lib/auth.ts` làm HTTP auth client nhỏ, không lưu access/refresh token trong localStorage.
- Các request gửi `credentials: "include"`.
- Một lần refresh được chia sẻ trong tab bằng promise; Web Locks dùng tên `docite-auth-refresh` để serialize giữa các tab, fallback về promise khi không có Web Locks.
- 401 được nhận diện bằng status typed error, không dựa trên chuỗi lỗi.
- Auth page gọi API thật cho login/register.
- App shell khôi phục phiên từ refresh cookie và không chạy refresh trực tiếp trong React StrictMode effect lần thứ hai nhờ single-flight.
- Các trang documents/chat/members đã chuyển sang API backend thật qua `apps/web/src/lib/backendApi.ts`; invite registration đã gọi endpoint API thật.
- Recovery quên mật khẩu nằm trong cùng card `/auth`: email → 6 ô OTP → mật khẩu mới, giữ recovery proof trong memory và tự quay về tab đăng nhập sau khi reset thành công.
- Route tương thích `/auth/forgot-password` và `/auth/reset-password` redirect về `/auth?recovery=1`.

### Recovery OTP

- Quên mật khẩu dùng OTP 6 chữ số qua SMTP, hết hạn sau 10 phút, cooldown gửi lại 60 giây, tối đa 5 lần nhập sai.
- OTP chỉ lưu dạng hash SHA-256; recovery proof dạng opaque, dùng một lần, hết hạn ngắn và chỉ trả về sau khi verify thành công.
- Endpoint quên mật khẩu luôn trả response generic để không lộ tài khoản tồn tại; lỗi SMTP cũng không làm lộ sự tồn tại.
- Reset thành công thu hồi toàn bộ refresh token đang hoạt động và không tự đăng nhập.
- `POST /v1/auth/forgot-password`, `POST /v1/auth/forgot-password/verify`, `POST /v1/auth/reset-password` đã thay thế reset-link token cũ.
- Migration `20261031_0004_password_reset_otp` đổi `token_hash` thành `otp_hash` và thêm failed attempts/recovery proof fields.

## Evidence

- `apps/api/.venv\\Scripts\\python.exe -m ruff check .`: **pass**.
- `apps/api/.venv\\Scripts\\python.exe -m ruff format --check .`: **pass**.
- `apps/api/.venv\\Scripts\\python.exe -m pytest tests/unit/ -v`: **22 passed**.
- `tests/integration/test_auth.py` trên database dev đã migrate `20261031_0004`: **11 passed** (bao gồm generic response, cooldown/resend, SMTP privacy, verify/reset OTP, one-time proof, revoke refresh, lockout 5 lần, expired OTP, logout 204, documents 404 khi thiếu tenant).
- `apps/web`: `npm run lint`: **pass**.
- `apps/web`: `npx tsc --noEmit -p tsconfig.app.json`: **pass**.
- `apps/web`: `npm run build`: **pass**; Vite production bundle generated successfully.

## Unresolved risks / next decisions

- Chưa có browser/Playwright evidence cho login, refresh qua reload và Web Locks ở desktop; theo quyết định phạm vi ngày 2026-10-31, mobile Playwright không phải quality gate.
- Chưa có frontend test runner để kiểm chứng concurrent 401 bằng test tự động; được chấp nhận hoãn.
- Đã chạy migration `20261031_0004` thành công trên database dev (`alembic upgrade head`) và toàn bộ 11 integration test đã chạy xanh trực tiếp trên database dev.
- Document ingestion còn chưa ghi các `Chunk` vào PostgreSQL, citation chat chưa có `document_id`, và delete chưa dọn vector Chroma; cần xử lý trước release.
- Đã sửa 2 lỗi runtime làm API dev dừng: `GET /v1/documents` trả 500 khi tenant trong JWT không còn tồn tại (nay trả 404), và `POST /v1/auth/logout` trả `Response` không có status code (nay trả 204). Có integration test cho cả hai.
- Teardown cũ của `tests/integration/test_auth.py` chạy `DELETE FROM tenants` không điều kiện trên database mà `DATABASE_URL` trỏ tới. Nay chỉ xóa tenant của user `@example.test`. Một lần chạy integration trước đó đã trỏ vào database dev; không xác định được dữ liệu dev nào đã bị xóa.
- Independent auth review trước đó đọc nhầm checkout nên không được xem là evidence độc lập; không block phạm vi hiện tại.

## Kết luận

Auth OTP backend/frontend, database migration dev `20261031_0004` và 2 lỗi runtime đã hoàn tất với evidence kiểm thử xanh (22 unit tests, 11 integration tests, 2 tenant isolation tests). Bước tiếp theo là khởi động API và kiểm tra giao diện desktop qua browser.
