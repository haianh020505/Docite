# Thiết kế: Luồng xác thực và khôi phục mật khẩu

## Ý định

Thống nhất trải nghiệm xác thực của Docite: đăng nhập, tạo tổ chức, gia nhập bằng mã mời và khôi phục mật khẩu. Auth shell hiện tại trong ảnh được giữ nguyên; khi người dùng chọn “Quên mật khẩu?”, chỉ nội dung card bên phải chuyển sang flow khôi phục mật khẩu nhiều bước.

## Mục tiêu

- Giữ `/auth` là entry point duy nhất cho các thao tác xác thực.
- Giữ ba tab hiện tại: **Đăng nhập**, **Tạo tổ chức mới**, **Gia nhập bằng mã mời**.
- Giữ nguyên cột giới thiệu, logo, nền gradient, vị trí card, phong cách card và spacing tổng thể.
- Trong recovery, thay khu vực tab/form trong cùng card bằng ba bước: email → OTP 6 số → mật khẩu mới.
- OTP hết hạn sau 10 phút, gửi lại sau 60 giây và tối đa 5 lần nhập sai.
- Không tiết lộ email có tồn tại hay không.
- Chỉ lưu hash OTP; OTP không xuất hiện trong API response hoặc log.
- Đổi mật khẩu thành công revoke toàn bộ refresh token cũ và không tự động đăng nhập.
- Giữ giao diện tiếng Việt, accessibility, autocomplete, loading/error states và reduced motion.

## Không làm

- Không thay `/auth` bằng các route riêng cho login/register/invite.
- Không giữ flow reset bằng link token trong UI mới.
- Không thêm OAuth, passkey, MFA hoặc email-provider SDK.
- Không tự động đăng nhập sau khi đổi mật khẩu.
- Không cho frontend chọn tenant hoặc role.
- Không sửa các màn hình app ngoài auth.
- Không kiểm tra mobile bằng Playwright; vẫn phải giữ responsive behavior không gây horizontal scroll.

## Chống mục tiêu

- Không chuyển người dùng về landing page khi bấm “Quên mật khẩu?”.
- Không tạo một recovery page có shell khác với giao diện đăng nhập.
- Không để card, input, button hoặc OTP boxes bị co/chồng lấn trên desktop.
- Không trả thông báo khác nhau giữa email tồn tại và email không tồn tại.
- Không lưu plaintext OTP, mật khẩu hoặc reset credential material.
- Không log `.env`, database password, `GROQ_API_KEY`, OTP hoặc email reset material.

## Ràng buộc hiện tại

- Frontend dùng React 19, TypeScript, React Router và CSS hiện có.
- `/auth` hiện có state/handler cho ba tab; login/register/invite thành công điều hướng tới `/app/chat`.
- Backend hiện có login, register, invite registration, refresh/logout và reset bằng link token.
- Refresh cookie là HTTP-only; access token chỉ nằm trong memory frontend.
- Tenant identity luôn do server xác định.
- Cần thay API reset-link bằng API OTP; không duy trì hai flow reset song song.
- Backend dùng FastAPI, SQLAlchemy async, Alembic và SMTP adapter chuẩn library hiện có.

## Các hướng đã cân nhắc

### A — Giữ auth shell và đưa recovery vào cùng card (được chọn)

- `/auth` vẫn hiển thị layout hai cột và ba tab ở trạng thái bình thường.
- Bấm “Quên mật khẩu?” chuyển card sang recovery state ngay trong `/auth`.
- Recovery gồm email, OTP 6 ô, rồi mật khẩu mới.
- Có link “Quay lại đăng nhập” để khôi phục card login.

**Đánh đổi:** `AuthPage` có thêm state machine nhỏ, nhưng trải nghiệm liền mạch và không nhân bản shell/layout.

### B — Giữ route recovery riêng nhưng tái sử dụng auth shell

- Forgot/reset có URL riêng và card tương đồng.
- Deep link reset thuận tiện hơn, nhưng không đúng yêu cầu “chỉ đổi nội dung card” và flow OTP không cần link reset.

### C — Tách mỗi bước thành route riêng

- Email, OTP và password có route riêng.
- URL/state rõ ràng, nhưng mất trải nghiệm card chuyển bước, tăng navigation và xử lý refresh giữa chừng.

**Quyết định:** chọn A vì đúng giao diện mong muốn, ít thay đổi kiến trúc và giữ flow trong một context.

## Flow người dùng

### 1. Đăng nhập

1. Mở `/auth`, mặc định tab **Đăng nhập**; `?tab=register` và `?tab=invite` vẫn được hỗ trợ.
2. Nhập email và mật khẩu.
3. Thiếu dữ liệu hoặc credential lỗi: báo lỗi trong card, giữ dữ liệu nhập và cho thử lại.
4. Đang gửi: disable CTA và hiển thị trạng thái loading.
5. Thành công: lưu session theo cơ chế hiện tại và chuyển tới `/app/chat`.
6. “Quên mật khẩu?” chuyển card sang recovery bước email.

### 2. Tạo tổ chức mới

1. Chọn tab **Tạo tổ chức mới**.
2. Nhập tên tổ chức, email quản trị viên và mật khẩu.
3. Gọi `POST /v1/auth/register`.
4. Lỗi hiển thị trong card; dữ liệu nhập được giữ.
5. Thành công tạo tenant/user admin và chuyển tới `/app/chat`.
6. Không thêm xác minh email trong phạm vi này.

### 3. Gia nhập bằng mã mời

1. Chọn tab **Gia nhập bằng mã mời**.
2. Nhập mã mời, email và mật khẩu.
3. Gọi `POST /v1/auth/register-with-invite`.
4. Mã sai/hết hạn, email đã dùng hoặc lỗi server hiển thị trong card.
5. Thành công nhận tenant/role từ server và chuyển tới `/app/chat`.
6. Frontend không chọn tenant hoặc role.

### 4. Recovery bước 1 — nhập email

1. Card giữ logo, card shell và phần giới thiệu bên trái; khu vực tab/form login được thay bằng recovery content.
2. Heading: **Quên mật khẩu?**
3. Hiển thị một input email có label rõ ràng và CTA **Gửi mã xác nhận**.
4. Gọi endpoint forgot-password mới với email.
5. Email tồn tại và email không tồn tại đều nhận cùng thông báo thành công chung.
6. Khi request đang chạy, disable CTA và hiển thị loading.
7. Khi thành công, chuyển card sang bước OTP mà không chuyển route.
8. Có link **Quay lại đăng nhập** để reset recovery state và hiển thị ba tab.
9. Lỗi mạng/server có thể thử lại, không làm mất email đã nhập.

### 5. Recovery bước 2 — OTP 6 chữ số

1. Heading: **Nhập mã xác nhận**.
2. Hiển thị mô tả mã đã được gửi tới email đã nhập; không hiển thị thông tin thừa có thể gây lộ account existence.
3. Hiển thị đúng 6 ô nhập riêng biệt, một ô cho mỗi chữ số.
4. Chỉ nhận số; nhập một số tự chuyển focus sang ô kế tiếp.
5. Backspace ở ô trống quay lại ô trước.
6. Dán chuỗi 6 số tự phân bổ vào sáu ô.
7. Khi đủ 6 số, tự kiểm tra hoặc cho CTA **Xác nhận mã**; implementation chọn cách ít state hơn nhưng phải không submit lặp.
8. Mã đúng chuyển sang bước mật khẩu mới.
9. Mã sai tăng failed-attempt count; tối đa 5 lần. Khi đạt giới hạn, mã hiện tại bị vô hiệu hóa và người dùng phải gửi mã mới.
10. Mã hết hạn sau 10 phút hiển thị lỗi rõ ràng và cho gửi mã mới.
11. Có **Gửi lại mã** nhưng chỉ enabled sau 60 giây; gửi lại tạo OTP mới và reset bộ đếm nhập sai.
12. Có link quay lại email để sửa địa chỉ; không quay về landing page.

### 6. Recovery bước 3 — mật khẩu mới

1. Heading: **Tạo mật khẩu mới**.
2. Hiển thị input mật khẩu mới và nhập lại mật khẩu.
3. Validate minimum length theo `LIMITS.minPasswordLength` và hai giá trị phải khớp.
4. Submit gọi endpoint reset-password mới với proof OTP/session recovery cần thiết.
5. Loading disable CTA và hiển thị **Đang cập nhật…**.
6. Thành công backend hash password mới, đánh dấu recovery proof đã dùng và revoke refresh token cũ.
7. Card chuyển về trạng thái đăng nhập trong cùng `/auth`, hiển thị notice: **Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại.**
8. Không tự động đăng nhập.
9. Nếu proof hết hạn hoặc đã dùng, báo lỗi và cho bắt đầu lại từ bước email.

## Thiết kế backend OTP

- Thay các endpoint reset-link bằng contract tối thiểu:
  - `POST /v1/auth/forgot-password`: nhận email, luôn trả response chung; nếu user active tồn tại thì tạo OTP và gửi email.
  - `POST /v1/auth/forgot-password/verify`: nhận email + OTP, kiểm tra hash, expiry, used state và attempt limit; trả một recovery proof ngắn hạn, không trả OTP/token database.
  - `POST /v1/auth/reset-password`: nhận recovery proof + password mới, kiểm tra proof một lần, hash password, revoke refresh tokens và commit transaction.
- OTP tạo bằng nguồn random an toàn, đúng 6 chữ số.
- Database chỉ lưu hash OTP/recovery proof cần thiết, `expires_at`, `used_at`, `failed_attempts`, `created_at` và thông tin user cần để revoke.
- Mỗi user chỉ có một OTP active; tạo request mới vô hiệu hóa OTP cũ.
- Counter sai phải được cập nhật atomically để giới hạn 5 lần khi có request đồng thời.
- Email adapter chỉ gửi OTP và hướng dẫn ngắn; không log mã thật.
- SMTP chưa cấu hình không được trả OTP về frontend hoặc log; response vẫn giữ privacy contract.
- Rate limiting toàn endpoint là rủi ro vận hành còn lại nếu hạ tầng hiện tại chưa có; không giả vờ đã có rate limiting.

## Thiết kế UI/auth shell

- Không tạo page shell mới cho recovery; tái sử dụng auth layout hiện tại.
- Auth shell vẫn `min-height: 100svh`, nền gradient/orbs, cột giới thiệu bên trái và card bên phải.
- Card desktop giữ chiều rộng ổn định; grid children có `min-width: 0`; card/input/button không bị co bất thường.
- Khi recovery, thay tabs và form bằng nội dung bước tương ứng; không đổi vị trí card.
- OTP row dùng flex/grid với sáu ô có kích thước đủ lớn, gap nhất quán và không overflow ở desktop.
- Mọi input có visible label hoặc accessible name; OTP group có legend/description phù hợp screen reader.
- Error gần vùng gây lỗi, có `role="alert"` hoặc status phù hợp; không chỉ dùng màu.
- Password fields giữ autocomplete và có thể hỗ trợ show/hide nếu pattern hiện tại cho phép.
- Giữ reduced-motion cho gradient/orbs và không dùng animation làm mất focus.
- Mobile reflow tự nhiên, không horizontal scroll; kiểm tra desktop là ưu tiên.

## Trạng thái và thông báo

| Tình huống | Hành vi |
|---|---|
| Thiếu dữ liệu | Lỗi tiếng Việt trong card, giữ dữ liệu nhập |
| Request đang chạy | Disable CTA, text loading, không submit lặp |
| Email forgot | Response chung cho email tồn tại/không tồn tại |
| OTP sai | Báo mã không đúng, còn số lần thử nếu phù hợp |
| OTP đạt 5 lần sai | Vô hiệu hóa mã, yêu cầu gửi mã mới |
| OTP hết hạn | Báo hết hạn, cho gửi mã mới |
| Chưa hết cooldown | Disable resend và hiển thị thời gian còn lại |
| OTP đúng | Sang bước tạo mật khẩu mới |
| Proof hết hạn/đã dùng | Báo lỗi, cho bắt đầu lại từ email |
| Reset thành công | Quay về login state trong cùng card, yêu cầu đăng nhập lại |
| Mạng/API lỗi | Báo lỗi có thể thử lại, không mất dữ liệu |

## Phạm vi file dự kiến

- `apps/web/src/pages/AuthPage.tsx`: thêm state machine recovery, render email/OTP/password steps, 6 OTP inputs, resend/cooldown và login success notice.
- `apps/web/src/pages/ForgotPasswordPage.tsx`: loại bỏ khỏi flow hoặc redirect tương thích về `/auth` recovery state; không giữ UI recovery thứ hai.
- `apps/web/src/pages/ResetPasswordPage.tsx`: loại bỏ khỏi flow link-token hoặc redirect tương thích; không duy trì reset-link UI song song.
- `apps/web/src/App.tsx`: route tương thích nếu cần, nhưng `/auth` là entry point recovery.
- `apps/web/src/lib/auth.ts`: thay helper reset-link bằng API helper cho request OTP, verify OTP và reset bằng recovery proof.
- `apps/web/src/index.css`: sửa shared auth layout root cause và thêm style tối thiểu cho OTP row/boxes.
- `apps/api/app/api/v1/auth.py`: thay reset-link handlers bằng OTP endpoints, giữ login/register/refresh contract.
- `apps/api/app/models/password_reset_token.py` hoặc model recovery tương đương: lưu hash OTP, expiry, used state và failed attempts.
- `apps/api/app/core/email.py`: đổi nội dung email từ reset URL sang OTP, vẫn dùng SMTP chuẩn library.
- `apps/api/app/core/config.py` và `.env.example`: thêm các giá trị OTP nếu chưa có, mặc định 10 phút/60 giây/5 lần ở lớp phù hợp.
- Migration Alembic mới nếu schema thay đổi.
- `apps/api/tests/unit/` và `apps/api/tests/integration/test_auth.py`: test privacy, OTP lifecycle, attempt limit, expiry, resend, reset và session revocation.
- Frontend test harness nếu đã có; không thêm test framework chỉ cho feature này.

## Kiểm thử và bằng chứng

- Desktop browser: `/auth` hiển thị đúng layout hiện tại; recovery thay đúng phần card, không co/chồng lấn.
- Navigation: login → recovery, recovery back → login tabs, success → login state.
- OTP interactions: nhập từng ô, auto-focus, backspace, paste, ký tự không phải số, đủ 6 số.
- OTP security: hash-only storage, generic email response, expiry 10 phút, resend cooldown 60 giây, 5 failed attempts, single active code, one-time proof.
- Reset: password mới dùng được, password cũ bị từ chối, refresh tokens cũ bị revoke.
- API/backend: unit/integration tests, migration check và `alembic check` nếu migration bị chạm.
- Frontend: lint, typecheck, production build.
- Không in `.env`, database password, `GROQ_API_KEY`, OTP, token hoặc reset URL trong output.

## Việc còn lại cho builder

- Xác định state machine nhỏ nhất cho ba bước recovery trong `AuthPage`.
- Chọn cơ chế recovery proof tối thiểu và an toàn sau verify OTP; không expose token material.
- Xác định cách tương thích route cũ `/auth/forgot-password` và `/auth/reset-password` nếu người dùng có bookmark/email cũ; ưu tiên redirect về `/auth` thay vì duy trì UI thứ hai.
- Tái sử dụng class/token/component hiện có trước khi tạo abstraction mới.
- Giữ thay đổi tối giản và không thay đổi tenant boundary.
