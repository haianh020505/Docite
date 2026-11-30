# Tài liệu Thiết kế Cơ sở dữ liệu Docite (`docs/db.md`)

Hệ thống Docite sử dụng hệ quản trị cơ sở dữ liệu quan hệ **PostgreSQL 16**, kết hợp với **SQLAlchemy 2.0 (Async)** và công cụ quản lý migration **Alembic**.

---

## I. Tổng quan Kiến trúc Dữ liệu

### 1. Triết lý Thiết kế: Cách ly Đa người thuê (Multi-tenant Isolation)
- **`tenant_id` trên mọi thực thể:** Mọi bảng nghiệp vụ (`users`, `invites`, `documents`, `chunks`, `chat_sessions`, `messages`) đều bắt buộc mang cột `tenant_id`.
- **Khóa ngoại phức hợp (Composite Foreign Keys):** Thay vì chỉ tham chiếu theo ID đơn thuần (ví dụ `user_id`), các bảng tham chiếu theo cặp `(user_id, tenant_id)`. Điều này biến PostgreSQL thành "người gác cổng" ở tầng thấp nhất: **không thể có tình trạng một bản ghi thuộc Tenant A tham chiếu sang bản ghi thuộc Tenant B**.

### 2. Sơ đồ Quan hệ Thực thể (ERD)

```mermaid
erDiagram
    TENANTS ||--o{ USERS : "chứa"
    USERS ||--o{ REFRESH_TOKENS : "sở hữu"
    USERS ||--o{ PASSWORD_RESET_TOKENS : "sở hữu"
    USERS ||--o{ INVITES : "tạo"
    TENANTS ||--o{ INVITES : "phạm vi"
    TENANTS ||--o{ DOCUMENTS : "sở hữu"
    USERS ||--o{ DOCUMENTS : "tải lên"
    DOCUMENTS ||--o{ CHUNKS : "bóc tách thành"
    TENANTS ||--o{ CHUNKS : "phạm vi"
    USERS ||--o{ CHAT_SESSIONS : "sở hữu"
    TENANTS ||--o{ CHAT_SESSIONS : "phạm vi"
    CHAT_SESSIONS ||--o{ MESSAGES : "chứa"
    TENANTS ||--o{ MESSAGES : "phạm vi"
    REFRESH_TOKENS ||--o| REFRESH_TOKENS : "thay thế"

    TENANTS {
        uuid id PK
        string name
        bigint storage_quota_bytes
        bigint storage_used_bytes
        int max_documents
        int document_count
        timestamp created_at
    }
    USERS {
        uuid id PK
        uuid tenant_id FK
        string email UK
        string display_name
        string hashed_password
        string role
        boolean is_active
        timestamp created_at
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        string token_hash UK
        timestamp expires_at
        timestamp used_at
        timestamp revoked_at
        uuid replaced_by_id FK
        timestamp created_at
    }
    PASSWORD_RESET_TOKENS {
        uuid id PK
        uuid user_id FK
        string otp_hash
        timestamp expires_at
        int failed_attempts
        timestamp used_at
        string recovery_proof_hash UK
        timestamp recovery_proof_expires_at
        timestamp recovery_proof_used_at
        timestamp created_at
    }
    INVITES {
        uuid id PK
        uuid tenant_id FK
        uuid created_by FK
        string code_hash UK
        text code_ciphertext
        boolean is_reusable
        int use_count
        string role
        string status
        timestamp expires_at
        timestamp used_at
        timestamp revoked_at
        timestamp created_at
    }
    DOCUMENTS {
        uuid id PK
        uuid tenant_id FK
        uuid uploaded_by FK
        string filename
        string storage_path
        bigint size_bytes
        string content_hash
        string status
        text error_message
        int page_count
        int chunk_count
        timestamp created_at
        timestamp updated_at
    }
    CHUNKS {
        uuid id PK
        uuid tenant_id FK
        uuid document_id FK
        int chunk_index
        int page_number
        text content
        timestamp created_at
    }
    CHAT_SESSIONS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        string title
        boolean title_manually_set
        timestamp created_at
        timestamp updated_at
    }
    MESSAGES {
        uuid id PK
        uuid tenant_id FK
        uuid session_id FK
        string role
        text content
        jsonb sources
        timestamp created_at
    }
```

---

## II. Chi tiết Từng Bảng và Thuộc tính

---

### 1. Bảng `tenants` (Không gian Tổ chức)
* **Chức năng:** Quản lý thông tin tổ chức/doanh nghiệp sử dụng hệ thống và kiểm soát giới hạn tài nguyên (Quota). Mỗi tổ chức là một đơn vị độc lập hoàn toàn.

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh duy nhất toàn cầu cho mỗi tổ chức. |
| `name` | `VARCHAR(255)` | Not Null | Tên tổ chức (VD: "Khoa CNTT - ĐH Bách Khoa Hà Nội"). Ràng buộc không được để trống chuỗi rỗng. |
| `storage_quota_bytes` | `BIGINT` | Not Null, Default: `209715200` (200 MB) | Hạn mức dung lượng tối đa mà tổ chức được phép lưu trữ (200 MB). |
| `storage_used_bytes` | `BIGINT` | Not Null, Default: `0` | Tổng dung lượng thực tế hiện tại mà các tệp PDF của tổ chức này đang chiếm dụng (bytes). |
| `max_documents` | `INTEGER` | Not Null, Default: `20` | Số lượng tài liệu tối đa được tải lên (mặc định 20 tài liệu). |
| `document_count` | `INTEGER` | Not Null, Default: `0` | Số lượng tài liệu hiện có trong tổ chức. |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm tổ chức được khởi tạo. |

* **Ràng buộc đặc biệt (Check Constraints):**
  - `ck_tenants_name_not_blank`: Tên tổ chức không được chỉ toàn dấu cách trắng.
  - `ck_tenants_storage_in_range`: `0 <= storage_used_bytes <= storage_quota_bytes` (chặn vượt quá quota dung lượng ở mức DB).
  - `ck_tenants_document_count_in_range`: `0 <= document_count <= max_documents` (chặn vượt quá số lượng tài liệu ở mức DB).

---

### 2. Bảng `users` (Người dùng)
* **Chức năng:** Quản lý tài khoản đăng nhập của người dùng trong hệ thống, bao gồm vai trò, trạng thái kích hoạt và định danh tổ chức.

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh duy nhất cho mỗi người dùng. |
| `tenant_id` | `UUID` | **FK** $\rightarrow$ `tenants.id` (CASCADE), Not Null | Cho biết người dùng này thuộc tổ chức nào. |
| `email` | `VARCHAR(255)` | Not Null | Địa chỉ email đăng nhập (duy nhất trên toàn hệ thống thông qua chỉ mục `lower(email)`). |
| `display_name` | `VARCHAR(100)` | Nullable | Tên hiển thị người dùng mong muốn (hỗ trợ đổi trong Cài đặt). |
| `hashed_password` | `VARCHAR(255)` | Not Null | Chuỗi mật khẩu đã được băm bảo mật bằng thuật toán **Argon2id** (chống brute-force và rò rỉ mật khẩu gốc). |
| `role` | `VARCHAR(50)` | Not Null, Default: `'member'` | Quyền hạn: `'admin'` (quản trị tổ chức) hoặc `'member'` (thành viên thông thường). |
| `is_active` | `BOOLEAN` | Not Null, Default: `true` | Trạng thái hoạt động (`false` khi tài khoản bị Deactivate/vô hiệu hóa bởi Admin). |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Ngày giờ tạo tài khoản. |

* **Ràng buộc đặc biệt:**
  - `ck_users_role`: Chỉ chấp nhận 2 giá trị `'admin'` hoặc `'member'`.
  - `uq_users_id_tenant`: Cặp `(id, tenant_id)` là duy nhất để phục vụ khóa ngoại phức hợp từ các bảng khác.
  - Chỉ mục `ix_users_email_lower`: Đảm bảo không thể tạo hai email trùng nhau dù viết hoa hay viết thường.

---

### 3. Bảng `refresh_tokens` (Phiên đăng nhập & Xoay vòng Token)
* **Chức năng:** Phục vụ cơ chế **Refresh Token Rotation**. Giúp người dùng duy trì đăng nhập mà không cần lưu token vĩnh viễn, đồng thời phát hiện token bị đánh cắp.

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh của bản ghi refresh token. |
| `user_id` | `UUID` | **FK** $\rightarrow$ `users.id` (CASCADE), Not Null | Thuộc về tài khoản nào. |
| `token_hash` | `VARCHAR(64)` | **Unique**, Not Null | Giá trị băm SHA-256 của refresh token thực tế (máy chủ không lưu token gốc). |
| `expires_at` | `TIMESTAMP WITH TZ` | Not Null | Thời điểm hết hạn của token (thường là 7 ngày). |
| `used_at` | `TIMESTAMP WITH TZ` | Nullable | Thời điểm token này đã được sử dụng để đổi lấy Access Token mới (dùng 1 lần). |
| `revoked_at` | `TIMESTAMP WITH TZ` | Nullable | Thời điểm token bị thu hồi chủ động (khi người dùng bấm Đăng xuất hoặc bị phát hiện tái sử dụng trái phép). |
| `replaced_by_id` | `UUID` | **FK** $\rightarrow$ `refresh_tokens.id` (SET NULL) | Trỏ đến ID của token mới thay thế nó trong chuỗi xoay vòng token (Token Rotation Chain). |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm cấp token. |

---

### 4. Bảng `password_reset_tokens` (Khôi phục Mật khẩu & OTP)
* **Chức năng:** Quản lý mã OTP 6 số phục vụ luồng "Quên mật khẩu" và "Đổi mật khẩu bảo mật".

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh bản ghi khôi phục mật khẩu. |
| `user_id` | `UUID` | **FK** $\rightarrow$ `users.id` (CASCADE), Not Null | Tài khoản cần khôi phục hoặc xác nhận đổi mật khẩu. |
| `otp_hash` | `VARCHAR(64)` | Not Null | Giá trị băm SHA-256 của mã OTP 6 số (chống xem trộm mã từ DB). |
| `expires_at` | `TIMESTAMP WITH TZ` | Not Null | Thời hạn của OTP (thường là 10–15 phút). |
| `failed_attempts` | `INTEGER` | Not Null, Default: `0` | Số lần nhập sai OTP (chống tấn công brute-force; nhập sai quá giới hạn sẽ hủy token). |
| `used_at` | `TIMESTAMP WITH TZ` | Nullable | Đánh dấu thời điểm OTP được xác thực thành công. |
| `recovery_proof_hash`| `VARCHAR(64)` | **Unique**, Nullable | Mã băm của Proof Token (cấp tạm sau khi nhập đúng OTP để cho phép submit mật khẩu mới). |
| `recovery_proof_expires_at` | `TIMESTAMP WITH TZ` | Nullable | Thời hạn của Proof Token (ngắn hạn, 5 phút). |
| `recovery_proof_used_at` | `TIMESTAMP WITH TZ` | Nullable | Thời điểm mật khẩu mới đã được đổi thành công bằng Proof này. |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm yêu cầu tạo mã OTP. |

---

### 5. Bảng `invites` (Mã mời Tham gia Tổ chức)
* **Chức năng:** Quản lý mã mời do Admin sinh ra để tuyển thêm Member hoặc Admin mới vào tổ chức mà không cần hệ thống email phức tạp.

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh bản ghi mã mời. |
| `tenant_id` | `UUID` | **FK** $\rightarrow$ `tenants.id` (CASCADE), Not Null | Mã mời thuộc về tổ chức nào. |
| `created_by` | `UUID` | Not Null, Composite FK cùng `tenant_id` $\rightarrow$ `users` | Người tạo mã mời (bắt buộc phải là Admin của chính tổ chức đó). |
| `code_hash` | `VARCHAR(64)` | **Unique**, Not Null | Băm SHA-256 của chuỗi mã mời để tra cứu tức thì khi người dùng nhập mã. |
| `code_ciphertext` | `TEXT` | Nullable | Chuỗi mã mời đã được mã hóa hai chiều bằng **Fernet** (dùng khóa bí mật riêng) để Admin có thể xem lại/sao chép trên giao diện. |
| `is_reusable` | `BOOLEAN` | Not Null, Default: `false` | Cờ phân biệt: `false` = Mã dùng 1 lần (dành cho Admin); `true` = Mã dùng chung nhiều lần (dành cho Member). |
| `use_count` | `INTEGER` | Not Null, Default: `0` | Bộ đếm số thành viên đã tham gia thành công bằng mã mời này. |
| `role` | `VARCHAR(50)` | Not Null, Default: `'member'` | Quyền mà người tham gia sẽ nhận (`'admin'` hoặc `'member'`). |
| `status` | `VARCHAR(50)` | Not Null, Default: `'active'` | Trạng thái: `'active'` (đang hiệu lực), `'used'` (đã dùng hết), `'expired'` (hết hạn), `'revoked'` (đã bị thu hồi). |
| `expires_at` | `TIMESTAMP WITH TZ` | Not Null | Hạn sử dụng (mặc định 7 ngày kể từ khi tạo). |
| `used_at` | `TIMESTAMP WITH TZ` | Nullable | Thời điểm mã được dùng (đối với mã dùng 1 lần). |
| `revoked_at` | `TIMESTAMP WITH TZ` | Nullable | Thời điểm Admin bấm Thu hồi mã. |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm tạo mã mời. |

* **Ràng buộc đặc biệt:**
  - `ck_invites_reusable_role`: Ràng buộc an toàn: Chỉ có vai trò `'member'` mới được phép đặt `is_reusable = true`. Mã cấp quyền Admin tuyệt đối không được dùng nhiều lần.

---

### 6. Bảng `documents` (Tài liệu Tải lên)
* **Chức năng:** Lưu trữ thông tin và trạng thái của các tệp PDF được tải lên kho tài liệu của từng tổ chức.

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh tài liệu. |
| `tenant_id` | `UUID` | **FK** $\rightarrow$ `tenants.id` (CASCADE), Not Null | Tài liệu thuộc về tổ chức nào. |
| `uploaded_by` | `UUID` | Not Null, Composite FK cùng `tenant_id` $\rightarrow$ `users` | Người tải lên (phải thuộc cùng tổ chức). |
| `filename` | `VARCHAR(512)` | Not Null | Tên file gốc của tài liệu (ví dụ: `Quy_che_dao_tao_2026.pdf`). |
| `storage_path` | `VARCHAR(1024)`| Not Null | Đường dẫn lưu trữ file vật lý trên server (`uploads/{tenant_id}/{doc_id}.pdf`). |
| `size_bytes` | `BIGINT` | Not Null | Kích thước file tính bằng byte (kiểm tra không vượt quá 20 MB). |
| `content_hash` | `VARCHAR(64)` | Not Null | Mã băm SHA-256 nội dung file. Cặp `(tenant_id, content_hash)` là duy nhất để chống tải trùng file trong tổ chức. |
| `status` | `VARCHAR(50)` | Not Null, Default: `'processing'` | Trạng thái xử lý của tài liệu: `'processing'`, `'ready'` (sẵn sàng), hoặc `'failed'` (lỗi). |
| `error_message` | `TEXT` | Nullable | Chi tiết lỗi nếu quá trình xử lý tài liệu thất bại. |
| `page_count` | `INTEGER` | Nullable | Tổng số trang của tệp PDF (được cập nhật sau khi bóc tách). |
| `chunk_count` | `INTEGER` | Nullable | Số đoạn văn bản (chunks) được chia ra từ file. |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm tải file lên. |
| `updated_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm cập nhật trạng thái gần nhất. |

---

### 7. Bảng `chunks` (Đoạn Văn bản Bóc tách)
* **Chức năng:** Lưu trữ các đoạn văn bản bóc tách từ file PDF phục vụ tra cứu từ khóa chính xác (BM25) và lấy trích dẫn nguồn văn bản hiển thị cho người dùng.

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh duy nhất cho mỗi đoạn văn bản. |
| `tenant_id` | `UUID` | **FK** $\rightarrow$ `tenants.id` (CASCADE), Not Null | Thuộc tổ chức nào. |
| `document_id` | `UUID` | Not Null, Composite FK cùng `tenant_id` $\rightarrow$ `documents` | Thuộc tài liệu nào. |
| `chunk_index` | `INTEGER` | Not Null | Thứ tự của đoạn trong tài liệu (0, 1, 2, ...). Cặp `(document_id, chunk_index)` là duy nhất. |
| `page_number` | `INTEGER` | Nullable | Số trang PDF chứa đoạn văn bản này (phục vụ trích dẫn Citation). |
| `content` | `TEXT` | Not Null | Nội dung văn bản thô của đoạn trích. |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm tạo chunk. |

---

### 8. Bảng `chat_sessions` (Phiên Hội thoại)
* **Chức năng:** Quản lý các cuộc trò chuyện hỏi đáp. Đảm bảo tính riêng tư: phiên chat thuộc về một người dùng cụ thể trong tổ chức.

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh phiên trò chuyện. |
| `tenant_id` | `UUID` | **FK** $\rightarrow$ `tenants.id` (CASCADE), Not Null | Phiên chat thuộc tổ chức nào. |
| `user_id` | `UUID` | Not Null, Composite FK cùng `tenant_id` $\rightarrow$ `users` | Người tạo và sở hữu phiên chat (Admin không xem được chat của Member). |
| `title` | `VARCHAR(200)`| Not Null, Default: `'Cuộc trò chuyện mới'` | Tiêu đề cuộc trò chuyện (tự động lấy từ câu hỏi đầu tiên hoặc do người dùng tự sửa). |
| `title_manually_set`| `BOOLEAN` | Not Null, Default: `false` | Đánh dấu người dùng đã tự đổi tên thủ công (để hệ thống không ghi đè lại tên). |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Ngày giờ tạo cuộc trò chuyện. |
| `updated_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm có tin nhắn mới nhất (phục vụ sắp xếp trên thanh sidebar). |

---

### 9. Bảng `messages` (Tin nhắn & Trích dẫn Nguồn)
* **Chức năng:** Lưu trữ lịch sử từng tin nhắn trong cuộc hội thoại (câu hỏi của user và câu trả lời của trợ lý AI kèm nguồn trích dẫn).

| Tên thuộc tính | Kiểu dữ liệu | Ràng buộc | Vai trò & Ý nghĩa |
|---|---|---|---|
| `id` | `UUID` | **PK**, Default: `uuid4` | Định danh tin nhắn. |
| `tenant_id` | `UUID` | **FK** $\rightarrow$ `tenants.id` (CASCADE), Not Null | Thuộc tổ chức nào. |
| `session_id` | `UUID` | Not Null, Composite FK cùng `tenant_id` $\rightarrow$ `chat_sessions` | Nằm trong phiên hội thoại nào. |
| `role` | `TEXT` | Not Null | Vai trò người gửi: `'user'` (người hỏi) hoặc `'assistant'` (hệ thống trả lời). |
| `content` | `TEXT` | Not Null | Nội dung văn bản của tin nhắn. |
| `sources` | `JSONB` | Not Null, Default: `'[]'` | Danh sách trích dẫn nguồn (lưu dưới dạng JSON: tên file, số trang, đoạn trích ngắn) để hiển thị các chip trích dẫn phía frontend. |
| `created_at` | `TIMESTAMP WITH TZ` | Not Null, Server Default: `NOW()` | Thời điểm gửi tin nhắn. |

---

## III. Các Điểm Sáng Kỹ Thuật Khi Trình Bày Với Thầy

1. **Bảo mật Cách ly Tuyệt đối bằng Composite Foreign Keys:**
   - Tại các bảng phụ thuộc (`documents`, `chunks`, `invites`, `chat_sessions`, `messages`), hệ thống sử dụng cú pháp:
     ```sql
     FOREIGN KEY (user_id, tenant_id) REFERENCES users(id, tenant_id)
     ```
   - Khóa ngoại kép này ngăn chặn 100% việc tạo ra các dữ liệu "nhầm tổ chức", đảm bảo tính toàn vẹn dữ liệu ngay cả khi có lỗi logic phía code ứng dụng.

2. **Bảo vệ Mật khẩu & Token theo Tiêu chuẩn OWASP:**
   - Mật khẩu: băm bằng **Argon2id** (thuật toán đoạt giải Password Hashing Competition, chống tấn công ASIC/GPU).
   - Refresh Token: áp dụng cơ chế **Token Rotation** và chỉ lưu chuỗi băm **SHA-256** trong CSDL. Nếu hacker lấy được database cũng không thể dùng hash này để đăng nhập.
   - Mã mời: mã hóa **Fernet** hai chiều cho phép Admin phục hồi mã hiển thị, nhưng lưu mã băm độc lập để kiểm tra lúc đăng ký.

3. **Toàn vẹn Dung lượng & Quota Cấp Database:**
   - Hạn mức Quota không chỉ được kiểm tra bằng code Python mà còn có ràng buộc `CHECK (storage_used_bytes <= storage_quota_bytes)` trong PostgreSQL, đảm bảo dữ liệu không bao giờ bị tràn quota ngoài ý muốn.

