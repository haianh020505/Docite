# Báo cáo tuần 2 — Database schema và migration

## Mục tiêu

Tạo schema PostgreSQL nền tảng cho Docite trước khi triển khai behavior của
xác thực, tài liệu và chat; giữ tenant boundary ở cả application model và
foreign key database.

## Đã triển khai

- SQLAlchemy 2 async metadata cho 8 bảng: `tenants`, `users`,
  `refresh_tokens`, `invites`, `documents`, `chunks`, `chat_sessions`,
  `messages`.
- Alembic revisions `20261030_0001_initial_schema.py` và
  `20261030_0002_direct_tenant_foreign_keys.py` tạo toàn bộ schema từ
  database rỗng và có `downgrade()` đối xứng.
- `users.is_active` có mặt ngay trong migration đầu tiên; email được unique
  toàn hệ thống bằng unique expression index `lower(email)`, nên email đã
  deactivate vẫn được giữ và không thể tạo account trùng.
- Invite chỉ lưu `code_hash`; plaintext được dành cho response một lần của
  service tạo invite trong tuần 4. Bảng có đủ `status`, `expires_at`,
  `used_at`, `revoked_at` cho atomic claim/revoke.
- Refresh token có `token_hash` unique, `expires_at`, `used_at`, `revoked_at`,
  `replaced_by_id`, cùng index theo `(user_id, expires_at)`.
- Document/chunk/chat/message/invite dùng composite foreign key có
  `tenant_id`, ngăn liên kết record sang tenant khác ngay tại database.
- Check constraint cho role, document status, invite status, message role,
  quota và kích thước document; index tenant-scoped cho các truy vấn chính.
- Repository mẫu `list_documents(session, tenant_id)` không có biến thể
  unscoped.

## Mô hình quan hệ

```text
tenants
  ├── users
  │     ├── refresh_tokens
  │     ├── invites (created_by)
  │     ├── documents (uploaded_by) ─── chunks
  │     └── chat_sessions ─── messages
  └── (tenant_id xuất hiện trên mọi bảng tenant-owned)
```

Các child record giữ `tenant_id` và tham chiếu composite `(id, tenant_id)`
đến parent khi cần. Điều này bổ sung một lớp bảo vệ database bên cạnh filter
`tenant_id` bắt buộc trong repository/service.

## Chiến lược migration

- Một initial migration tạo toàn bộ bảng theo thứ tự phụ thuộc, bật `pgcrypto`
  để PostgreSQL sinh UUID bằng `gen_random_uuid()`.
- Migration có downgrade theo thứ tự ngược: messages → chat sessions → chunks
  → documents → invites → refresh tokens → users → tenants.
- `alembic check` hiện báo `No new upgrade operations detected`; revision đang
  áp dụng là `20261030_0002 (head)`.

## Bằng chứng

Đã kiểm tra trên PostgreSQL local ở các lần chạy trước:

- `alembic upgrade head`: pass từ database ở `base`.
- Catalog thực tế: đủ 8 bảng; 97 constraints; 29 indexes.
- Unique index email thực tế: `ix_users_email_lower`.
- Unique token constraint/index thực tế: `refresh_tokens_token_hash_key`.
- Unit tests (bao gồm schema metadata tests): **18 passed**.
- Ruff check và format check: pass.

Trạng thái lần chạy baseline gần nhất:

- API unit: **18 passed**, 1 warning deprecation từ dependency
  `starlette.testclient` về `httpx2`.
- Tenant isolation integration: **bị chặn**, 2 test không xác thực được với
  PostgreSQL vì mật khẩu user `docite` bị từ chối. Đây là blocker môi trường,
  không phải bằng chứng test logic đã pass.
- Vì integration database chưa chạy được trong lần gần nhất, chưa có bằng chứng
  rollback hoặc composite-FK behavior đầy đủ trên `docite_test`.

- ERD độc lập: [docs/erd.md](../erd.md).

## Giới hạn và việc tiếp theo

- Chưa chạy được vòng `alembic downgrade base` trong phiên này vì permission
  classifier chặn thao tác phá hủy database. Hàm `downgrade()` đã có và offline
  SQL generation pass; cần chạy rollback trên database development riêng trước
  khi release.
- Repository/service auth, invite atomic claim, quota reservation và document
  behavior được để cho tuần 3–5; schema đã chuẩn bị các trường và constraint
  cần thiết.
