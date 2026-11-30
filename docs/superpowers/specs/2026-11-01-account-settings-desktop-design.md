# Account Settings Desktop Design

**Date:** 2026-11-01

## Intent

Thêm khu vực Cài đặt tài khoản cho mọi user Docite (admin và member), để họ tự quản lý tên hiển thị và mật khẩu mà không cần quyền quản trị tổ chức.

## Goals

- Có trang desktop `/app/settings` dùng chung cho admin và member.
- Cho chỉnh `display_name`; email và role chỉ đọc.
- Cho đổi mật khẩu bằng mật khẩu hiện tại.
- Sau khi đổi mật khẩu, thông báo rõ và đưa user về trang đăng nhập.
- Header cập nhật tên hiển thị ngay sau khi lưu.
- Giữ visual language hiện tại của Docite: canvas sáng, card trắng, cobalt CTA, Lucide icons, không thêm UI dependency.

## Non-goals

- Không đổi email, avatar, xóa tài khoản hoặc quản lý thiết bị.
- Không thêm organization settings.
- Không thêm Settings vào sidebar hoặc bottom navigation.
- Không thiết kế hoặc kiểm tra mobile/responsive trong phạm vi này; desktop là target duy nhất.
- Không tạo bảng `account_settings` riêng.

## Approaches

### A — Trang Settings desktop riêng (đã chọn)

Thêm route `/app/settings`, mở từ account menu ở header. Trang có hai card dọc: Hồ sơ cá nhân và Bảo mật. Đây là phương án phù hợp nhất với app shell hiện tại, giữ navigation chính dành cho Chat, Tài liệu và Members, đồng thời cho phép deep-link và mở rộng sau này.

### B — Drawer/modal từ header

Ít route hơn nhưng form đổi mật khẩu dài và khó quét; không phù hợp với thao tác bảo mật hoặc mở rộng settings.

### C — Tab trong Members

Trộn cài đặt cá nhân với quản trị tenant, làm mờ ranh giới quyền admin/member; không chọn.

## Desktop interaction design

Account trigger ở header hiển thị avatar chữ cái, tên hiển thị hoặc email fallback và role. Menu gồm `Cài đặt tài khoản` và `Đăng xuất`; logout được ngăn cách bằng divider và dùng styling danger tiết chế. Trigger có accessible name, `aria-expanded`, keyboard focus và vùng click đủ lớn.

Trang dùng content column rộng khoảng 720–800px, căn trái trong app shell. Heading `Cài đặt tài khoản` đi cùng mô tả ngắn. Hai card trắng xếp dọc, padding desktop 24px, radius 16px, border subtle và shadow nhẹ.

Card Hồ sơ cá nhân:

- `Tên hiển thị` là input duy nhất có thể sửa, tối đa 100 ký tự.
- Email và role là read-only với surface khác nhẹ; không dùng disabled để tránh cảm giác dữ liệu tạm thời bị khóa.
- Button `Lưu thay đổi` có loading khi gửi và status success/error rõ ràng.
- Sau success, session/header cập nhật ngay.

Card Bảo mật:

- Ba field có label rõ ràng: mật khẩu hiện tại, mật khẩu mới, xác nhận mật khẩu mới.
- Có show/hide control với accessible label và cho phép password manager/autofill.
- Lỗi hiển thị ngay dưới field tương ứng.
- Submit khóa trong lúc gửi.
- Success thông báo rằng các phiên đăng nhập sẽ bị thu hồi và user cần đăng nhập lại; frontend xóa session rồi chuyển tới `/auth`.

Không thêm animation nền hoặc stagger. Account menu dùng transition ngắn theo token hiện tại. Tôn trọng focus-visible và reduced motion.

## Data and API impact

Database chỉ cần migration thêm nullable `users.display_name` để tương thích user hiện có. Không cần bảng mới, index mới hoặc thay đổi tenant foreign keys.

Backend dự kiến thêm endpoint authenticated riêng cho profile và change-password; không dùng reset-password cho đổi mật khẩu khi đã đăng nhập. Change-password phải verify current password, hash password mới và revoke toàn bộ refresh token của user.

Frontend mở rộng `Session`/auth payload với `user_id` và `display_name`, thêm SettingsPage, route và account menu. Không thêm dependency.

## Constraints

- User-visible strings bằng tiếng Việt.
- Tenant identity vẫn server-derived; không cho client chọn tenant.
- Email vẫn là login identity read-only.
- Giữ Argon2 password hashing và refresh-token revocation hiện tại.
- Chỉ desktop UI và desktop/browser verification trong work item này.

## Verification

- API unit/integration tests cho display name, current-password validation, password mismatch, inactive user và refresh-token revocation.
- Migration/model consistency bằng `alembic check`.
- Frontend lint, TypeScript check và production build.
- Desktop browser walkthrough: account menu, mở Settings, lưu tên, hiển thị lỗi, đổi mật khẩu thành công và redirect về auth.
- Keyboard walkthrough cho account menu, form fields, show/hide controls và visible focus.

## Open builder calls

- `display_name` nullable trong migration đầu tiên; user có thể bổ sung sau khi đăng nhập.
- Không yêu cầu display name trong register/register-with-invite để giữ API contract hiện tại ổn định.
- Không cần audit log riêng cho thay đổi profile/password ở phạm vi MVP.
