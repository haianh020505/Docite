# Báo cáo hiện trạng hệ thống Docite

**Thời điểm báo cáo:** 01/11/2026  
**Đối tượng:** Báo cáo với giảng viên  
**Phạm vi:** Những thành phần đã được xây dựng trong repository hiện tại; phân biệt rõ phần đã triển khai, phần đã có nền tảng và phần chưa hoàn thiện.

---

## 1. Tóm tắt một câu

Docite hiện là một nền tảng hỏi–đáp trên tài liệu PDF theo mô hình **multi-tenant SaaS**: mỗi tổ chức có dữ liệu riêng, người dùng đăng nhập theo vai trò, quản trị viên upload tài liệu, hệ thống xử lý và lập chỉ mục nội dung, sau đó người dùng đặt câu hỏi và nhận câu trả lời có trích dẫn tên tài liệu và số trang.

Ở thời điểm hiện tại, hệ thống đã có một **vertical slice hoạt động tương đối đầy đủ** gồm: đăng ký tổ chức, đăng nhập, bảo mật phiên, quản lý thành viên/invite, upload và quản lý tài liệu, xử lý PDF nền, tìm kiếm vector theo tenant, chat riêng tư theo người dùng, giao diện React và các lớp kiểm thử nền tảng.

Tuy nhiên, đây chưa phải là phiên bản production hoàn chỉnh. Pipeline AI hiện đang chạy thực tế ở mức **dense retrieval bằng ChromaDB**; các thành phần nâng cao như BM25, hybrid fusion, reranking, multi-query và bộ đánh giá chất lượng vẫn đang trong kế hoạch hoặc chưa hoàn thiện đầy đủ.

---

## 2. Bài toán và mục tiêu hệ thống

Docite được xây dựng để giải quyết bài toán: một tổ chức có nhiều tài liệu PDF nội bộ và muốn cho thành viên đặt câu hỏi bằng ngôn ngữ tự nhiên, nhưng câu trả lời chỉ được phép dựa trên tài liệu thuộc tổ chức đó.

Các yêu cầu chính đã được đặt ra:

- Một hệ thống có thể phục vụ nhiều tổ chức độc lập.
- Người dùng của tổ chức này không được nhìn thấy tài liệu, vector, thành viên hoặc lịch sử chat của tổ chức khác.
- Quản trị viên có thể quản lý người dùng, lời mời và tài liệu.
- Người dùng có thể hỏi đáp với tài liệu bằng giao diện web.
- Câu trả lời phải có nguồn trích dẫn, tối thiểu là tên file và số trang.
- Nếu không tìm thấy nguồn phù hợp, hệ thống phải từ chối trả lời thay vì tự bịa thông tin.
- Mật khẩu, token phiên, mã mời và mã OTP không được lưu trực tiếp dưới dạng plaintext trong database.

---

## 3. Kiến trúc tổng thể

Hệ thống hiện gồm bốn khối chính:

### 3.1. Frontend

- Vite.
- React 19.
- TypeScript.
- React Router.
- Tailwind CSS 4.
- Giao diện và thông báo bằng tiếng Việt.
- App shell responsive với landing page, authentication, chat, documents và members.

Frontend không tự chọn `tenant_id`. Tenant hiện tại được xác định từ phiên đăng nhập do backend cấp.

### 3.2. Backend API

- FastAPI.
- SQLAlchemy 2 dạng async.
- PostgreSQL 16 là database quan hệ chính.
- Alembic dùng để quản lý migration.
- Uvicorn chạy API.
- FastAPI BackgroundTasks xử lý ingestion sau khi upload.

Backend chịu trách nhiệm xác thực, phân quyền, tenant isolation, quản lý dữ liệu, quota và gọi pipeline AI.

### 3.3. AI và retrieval

- PyMuPDF để đọc text từ PDF.
- FastEmbed để tạo embedding cục bộ.
- ChromaDB PersistentClient để lưu vector.
- Groq dùng cho bước sinh câu trả lời.
- Mỗi vector Chroma chứa metadata `tenant_id`, `document_id`, tên file, số trang và chỉ số chunk.

### 3.4. File storage

File PDF gốc được lưu tại thư mục local theo cấu trúc logic:

```text
UPLOAD_DIR/<tenant_id>/<document_id>.pdf
```

Tên file gốc chỉ được dùng làm thông tin hiển thị, không được dùng trực tiếp làm đường dẫn lưu trữ.

---

## 4. Những chức năng đã xây dựng

### 4.1. Đăng ký tổ chức và tài khoản quản trị đầu tiên

Người dùng có thể đăng ký một tổ chức mới bằng tên tổ chức, email và mật khẩu. Hệ thống sẽ:

1. Tạo một tenant mới.
2. Tạo user đầu tiên thuộc tenant đó.
3. Gán user đầu tiên vai trò `admin`.
4. Hash mật khẩu trước khi lưu.
5. Cấp access token.
6. Tạo refresh token và gửi qua cookie bảo mật.

### 4.2. Đăng nhập, đăng xuất và khôi phục phiên

Đã có các luồng:

- Login bằng email và mật khẩu.
- Access token dạng JWT.
- Refresh token dạng opaque lưu trong cookie.
- Refresh token rotation.
- Logout và revoke refresh token.
- Endpoint lấy thông tin user hiện tại.
- Tự động refresh một lần khi frontend gặp HTTP 401.
- Frontend giữ access token trong memory, không lưu access token vào localStorage.

### 4.3. Quản lý thành viên và lời mời

Admin có thể:

- Xem danh sách thành viên trong tenant.
- Đổi role giữa `admin` và `member`.
- Vô hiệu hóa thành viên.
- Kích hoạt lại thành viên.
- Tạo invite cho role admin hoặc member.
- Xem trạng thái invite.
- Thu hồi invite.

Invite có thời hạn mặc định bảy ngày và chỉ được sử dụng một lần. Khi user đăng ký bằng invite, role được lấy từ invite chứ không lấy tùy ý từ phía client.

Hệ thống cũng bảo vệ bất biến quan trọng: tenant không được bị đưa về trạng thái không còn active admin.

### 4.4. Upload và quản lý tài liệu

Admin có thể:

- Upload PDF.
- Xem danh sách tài liệu của tenant.
- Xem trạng thái xử lý.
- Xóa tài liệu.
- Theo dõi quota số file và dung lượng.

Các giới hạn mặc định hiện có:

- Tối đa 20 MB cho một file.
- Tối đa 20 tài liệu cho một tenant.
- Tối đa 200 MB dung lượng cho một tenant.

Hệ thống tính SHA-256 của nội dung file để phát hiện file trùng trong cùng tenant.

Trạng thái document gồm:

- `processing`: file đã nhận và đang được xử lý.
- `ready`: ingestion hoàn tất.
- `failed`: ingestion thất bại, có lưu thông báo lỗi giới hạn độ dài.

### 4.5. Ingestion PDF

Sau khi upload, hệ thống dùng background task để:

1. Đọc nội dung PDF.
2. Duyệt từng trang.
3. Bỏ qua trang không có text.
4. Chia nội dung thành các chunk có overlap.
5. Tạo embedding cho từng chunk.
6. Ghi vector vào ChromaDB.
7. Cập nhật trạng thái document thành `ready` hoặc `failed`.

Chunk vẫn giữ các thông tin quan trọng để citation:

- Tên file.
- Số trang.
- `document_id`.
- `chunk_index`.
- Nội dung text.

### 4.6. Chat hỏi đáp

Mỗi user có thể:

- Tạo chat session.
- Xem các session của chính mình.
- Đổi tên session.
- Xóa session.
- Xem message trong session.
- Gửi câu hỏi.
- Nhận câu trả lời và citation.

Một admin không được đọc chat session của user khác chỉ vì họ có quyền admin. Đây là một ranh giới privacy riêng, bổ sung cho tenant isolation.

### 4.7. Giao diện web

Frontend hiện đã có các màn hình chính:

- Landing page giới thiệu sản phẩm.
- Đăng ký và đăng nhập.
- Quên mật khẩu.
- Nhập OTP.
- Đặt lại mật khẩu.
- Chat và lịch sử hội thoại.
- Quản lý tài liệu.
- Quản lý thành viên và invite.
- App shell với sidebar, điều hướng và trạng thái loading/error/empty ở các khu vực chính.

---

## 5. Database PostgreSQL chi tiết

Database là phần quan trọng nhất để đảm bảo dữ liệu có cấu trúc, liên kết và không bị trộn giữa các tenant. Các bảng sử dụng UUID làm khóa chính và timestamp có timezone để ghi nhận thời gian tạo/cập nhật.

### 5.1. Bảng `tenants`

Đây là bảng đại diện cho một tổ chức hoặc không gian dữ liệu độc lập.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính của tenant |
| `name` | Tên tổ chức |
| `storage_quota_bytes` | Dung lượng tối đa tenant được sử dụng; mặc định 200 MB |
| `storage_used_bytes` | Dung lượng hiện đang sử dụng |
| `max_documents` | Số tài liệu tối đa; mặc định 20 |
| `document_count` | Số tài liệu hiện có |
| `created_at` | Thời điểm tạo tenant |

Các ràng buộc chính:

- Tên tổ chức không được rỗng.
- Quota và số tài liệu tối đa phải lớn hơn 0.
- Dung lượng đã dùng không âm và không vượt quota.
- Số tài liệu hiện tại không âm và không vượt giới hạn.

### 5.2. Bảng `users`

Lưu tài khoản người dùng thuộc một tenant.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính |
| `tenant_id` | Tenant sở hữu user |
| `email` | Email đăng nhập |
| `hashed_password` | Mật khẩu đã hash bằng Argon2, không lưu plaintext |
| `role` | `admin` hoặc `member` |
| `is_active` | User còn được phép đăng nhập hay không |
| `created_at` | Thời điểm tạo user |

Ràng buộc và index:

- Email được unique toàn hệ thống, không chỉ trong một tenant.
- Role chỉ có hai giá trị hợp lệ.
- `tenant_id` bắt buộc phải tồn tại trong `tenants`.
- Khi tenant bị xóa, user thuộc tenant bị cascade delete.
- User bị deactivate không bị xóa khỏi database; điều này bảo toàn identity email và cho phép reactivate đúng account cũ.

### 5.3. Bảng `refresh_tokens`

Lưu trạng thái server-side của refresh token.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính |
| `user_id` | User sở hữu token |
| `token_hash` | SHA-256 của refresh token raw |
| `expires_at` | Thời điểm hết hạn |
| `used_at` | Thời điểm token đã được sử dụng để rotation |
| `revoked_at` | Thời điểm token bị thu hồi |
| `replaced_by_id` | Token mới thay thế token cũ |
| `created_at` | Thời điểm tạo |

Database không lưu refresh token gốc. Nếu token bị lộ trong database, attacker không thể lấy trực tiếp giá trị cookie gốc từ cột này.

Quan hệ `replaced_by_id` tự tham chiếu đến chính bảng `refresh_tokens`, giúp theo dõi chuỗi rotation.

### 5.4. Bảng `password_reset_tokens`

Bảng này phục vụ quy trình quên mật khẩu bằng OTP.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính |
| `user_id` | User yêu cầu khôi phục |
| `otp_hash` | Hash SHA-256 của OTP |
| `expires_at` | Thời điểm OTP hết hạn |
| `failed_attempts` | Số lần nhập OTP sai |
| `used_at` | Đánh dấu OTP đã dùng |
| `recovery_proof_hash` | Hash của proof được cấp sau khi OTP đúng |
| `recovery_proof_expires_at` | Hạn của recovery proof |
| `recovery_proof_used_at` | Đánh dấu proof đã dùng |
| `created_at` | Thời điểm tạo |

Luồng bảo mật:

1. User gửi email.
2. Server tạo OTP và chỉ lưu hash OTP.
3. OTP có thời hạn mặc định 10 phút.
4. OTP sai làm tăng `failed_attempts`.
5. Khi vượt số lần sai tối đa, token bị vô hiệu hóa.
6. OTP đúng không đổi mật khẩu ngay mà cấp một `recovery_proof` ngắn hạn.
7. User dùng proof để đặt mật khẩu mới.
8. Sau khi đổi mật khẩu, toàn bộ refresh token đang hoạt động của user bị revoke.

Trong môi trường development, OTP đang được cấu hình cố định là `123456` để thuận tiện kiểm thử. Khi chạy production, hệ thống sinh OTP ngẫu nhiên sáu chữ số và gửi qua email SMTP. Đây là điểm phải cấu hình đúng trước khi demo production.

### 5.5. Bảng `invites`

Lưu lời mời thành viên vào tenant.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính |
| `tenant_id` | Tenant nhận lời mời |
| `created_by` | Admin tạo lời mời |
| `code_hash` | Hash SHA-256 của mã mời |
| `role` | Role sẽ cấp cho user mới |
| `status` | `active`, `used`, `expired` hoặc `revoked` |
| `expires_at` | Thời hạn invite |
| `used_at` | Thời điểm đã sử dụng |
| `revoked_at` | Thời điểm bị thu hồi |
| `created_at` | Thời điểm tạo |

Mã invite raw chỉ được trả về lúc tạo. Database chỉ lưu hash. Việc claim invite được thực hiện theo điều kiện status còn active và chưa hết hạn, nhằm hạn chế việc một invite bị dùng nhiều lần trong các request đồng thời.

### 5.6. Bảng `documents`

Lưu metadata của PDF, không lưu toàn bộ nội dung PDF trong PostgreSQL.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, định danh tài liệu |
| `tenant_id` | Tenant sở hữu tài liệu |
| `uploaded_by` | User upload |
| `filename` | Tên file hiển thị |
| `storage_path` | Đường dẫn file local |
| `size_bytes` | Kích thước file |
| `content_hash` | SHA-256 của nội dung file |
| `status` | `processing`, `ready` hoặc `failed` |
| `error_message` | Lỗi ingestion nếu có |
| `page_count` | Số trang sau khi xử lý |
| `chunk_count` | Số chunk đã tạo |
| `created_at` | Thời điểm upload |
| `updated_at` | Thời điểm cập nhật |

Các ràng buộc đáng chú ý:

- File phải có kích thước dương.
- Một tenant không được upload cùng một nội dung hai lần nhờ unique `(tenant_id, content_hash)`.
- `uploaded_by` và `tenant_id` được kiểm tra bằng composite foreign key, nên user của tenant A không thể được ghi nhận là uploader cho document của tenant B.

### 5.7. Bảng `chunks`

Đây là nơi dự kiến lưu text đã cắt nhỏ từ tài liệu để phục vụ sparse retrieval và citation lâu dài.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính |
| `tenant_id` | Tenant của chunk |
| `document_id` | Tài liệu chứa chunk |
| `chunk_index` | Thứ tự chunk trong tài liệu |
| `page_number` | Số trang nguồn |
| `content` | Text của chunk |
| `created_at` | Thời điểm tạo |

Ràng buộc:

- Composite foreign key `(document_id, tenant_id)` trỏ đến đúng document cùng tenant.
- `(document_id, chunk_index)` là unique.
- Xóa document sẽ cascade xóa các chunk PostgreSQL.

**Lưu ý hiện trạng:** Bảng đã được thiết kế và migration/model đã có, nhưng luồng ingestion hiện tại đang ghi embedding vào ChromaDB và trả về số lượng chunk; việc persist chunk text đầy đủ vào PostgreSQL để chạy BM25 chưa hoàn thiện. Vì vậy không nên báo cáo rằng hybrid retrieval đã hoàn thành.

### 5.8. Bảng `chat_sessions`

Lưu các cuộc trò chuyện của user.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính |
| `tenant_id` | Tenant của session |
| `user_id` | User sở hữu session |
| `title` | Tiêu đề cuộc trò chuyện |
| `title_manually_set` | User đã tự đổi tên hay chưa |
| `created_at` | Thời điểm tạo |
| `updated_at` | Thời điểm cập nhật |

Composite foreign key `(user_id, tenant_id)` bảo đảm session không thể gắn user của tenant này với tenant khác.

Ngoài tenant scope, API luôn kiểm tra cả `user_id`. Vì vậy chat là **user-private**, không phải chỉ tenant-private.

### 5.9. Bảng `messages`

Lưu các message trong session.

| Cột | Ý nghĩa |
|---|---|
| `id` | UUID, khóa chính |
| `tenant_id` | Tenant của message |
| `session_id` | Session chứa message |
| `role` | `user` hoặc `assistant` |
| `content` | Nội dung message |
| `sources` | JSONB chứa citation snapshot |
| `created_at` | Thời điểm tạo |

Ràng buộc:

- Role chỉ được là `user` hoặc `assistant`.
- Composite foreign key `(session_id, tenant_id)` bảo đảm message thuộc đúng session và tenant.
- Xóa session sẽ cascade xóa message.
- `sources` dùng JSONB để lưu citation đi kèm câu trả lời assistant.

---

## 6. Bảo mật và xác thực

### 6.1. Hash mật khẩu bằng Argon2

Mật khẩu không được lưu trực tiếp. Khi đăng ký hoặc đổi mật khẩu:

- Backend nhận plaintext password qua kết nối HTTP được cấu hình bảo mật.
- Password được hash bằng Argon2 thông qua `pwdlib`.
- Database chỉ lưu chuỗi hash trong `users.hashed_password`.
- Khi login, password nhập vào được verify với hash; hệ thống không giải mã hash.

Argon2 phù hợp cho password hashing vì cố tình làm cho việc thử nhiều password trở nên tốn CPU và memory hơn so với hash thông thường như SHA-256.

SHA-256 trong hệ thống chỉ dùng cho các giá trị token ngẫu nhiên như refresh token, invite code và OTP; nó không thay thế Argon2 cho password.

### 6.2. Access token JWT

Access token là JWT có thời hạn mặc định 15 phút, được ký bằng secret key và thuật toán HS256.

JWT chứa các claim chính:

- `sub`: ID user.
- `tenant_id`: ID tenant của user.
- `role`: `admin` hoặc `member`.
- `iat`: thời điểm phát hành.
- `exp`: thời điểm hết hạn.

Backend kiểm tra chữ ký, thuật toán và các claim bắt buộc trước khi cho phép truy cập endpoint bảo vệ.

Điểm quan trọng: `tenant_id` trong request không do client tự chọn. Backend lấy tenant từ JWT đã verify.

### 6.3. Refresh token

Refresh token là chuỗi ngẫu nhiên, không chứa thông tin tenant hay role trực tiếp.

- Raw token được gửi trong HttpOnly cookie.
- Database chỉ lưu SHA-256 hash.
- Cookie có `SameSite=Lax`.
- Cookie có path `/v1/auth`.
- Trong production cookie được đánh dấu `Secure`.
- Token có thời hạn mặc định 7 ngày.
- Mỗi lần refresh, token cũ bị đánh dấu đã dùng và tạo token mới.
- Nếu token đã dùng lại, hệ thống coi đó là dấu hiệu replay và revoke các token của user.

### 6.4. OTP quên mật khẩu

OTP không được lưu plaintext. Hệ thống có:

- Thời hạn OTP.
- Giới hạn số lần nhập sai.
- Đánh dấu OTP đã dùng.
- Recovery proof riêng sau khi xác thực OTP thành công.
- Revoke toàn bộ refresh token sau khi đổi mật khẩu.
- Generic response cho yêu cầu forgot-password để hạn chế email enumeration.

### 6.5. Phân quyền

Có hai role chính:

- `admin`: quản lý tài liệu, thành viên và invite.
- `member`: xem tài liệu và sử dụng chat, không được thực hiện thao tác admin.

Frontend chỉ ẩn/hiện control theo role để cải thiện UX. Quyền thật luôn được kiểm tra tại API; user không thể tự sửa role bằng cách thay đổi giao diện.

### 6.6. Tenant isolation

Tenant isolation được bảo vệ ở nhiều lớp:

1. JWT xác định tenant hiện tại.
2. Dependency API cung cấp tenant ID đã verify.
3. Query PostgreSQL luôn lọc `tenant_id`.
4. Foreign key trực tiếp bảo đảm row thuộc tenant tồn tại.
5. Composite foreign key ngăn liên kết chéo tenant.
6. Chroma query bắt buộc có `where={"tenant_id": tenant_id}`.
7. Vector ID cũng chứa tenant ID.
8. File storage nằm dưới thư mục tenant.
9. Chat kiểm tra thêm `user_id` để giữ private history.

Đây là một trong những điểm mạnh nhất của thiết kế hiện tại: isolation không chỉ phụ thuộc vào lập trình viên nhớ thêm một điều kiện query, mà còn được database và vector metadata hỗ trợ.

---

## 7. Luồng xử lý tài liệu và hỏi đáp

### 7.1. Luồng upload

```text
Admin chọn PDF
    ↓
Backend kiểm tra extension, kích thước và quota
    ↓
Khóa tenant để reserve document_count và storage_used_bytes
    ↓
Tính SHA-256 để chống trùng trong tenant
    ↓
Lưu file vào thư mục tenant/document_id
    ↓
Tạo document với status = processing
    ↓
BackgroundTasks chạy ingestion
```

### 7.2. Luồng ingestion hiện tại

```text
PDF bytes
    ↓
PyMuPDF đọc text theo từng page
    ↓
Chia text thành các chunk có overlap
    ↓
FastEmbed tạo embedding
    ↓
ChromaDB lưu vector + tenant/document/page metadata
    ↓
Document chuyển sang ready
```

Nếu có lỗi, document chuyển sang `failed` và lưu `error_message`.

### 7.3. Luồng hỏi đáp hiện tại

```text
User question
    ↓
Tạo query embedding
    ↓
ChromaDB tìm top-k vector có tenant_id tương ứng
    ↓
Lọc theo no-source threshold
    ↓
Nếu không có nguồn: trả lời từ chối, không gọi LLM
    ↓
Nếu có nguồn: ghép context
    ↓
Gọi Groq Llama 3.3 70B với instruction chỉ trả lời từ context
    ↓
Trả answer + filename + page_number + excerpt
```

Cơ chế no-source là một guardrail quan trọng: khi không có nguồn đạt ngưỡng, hệ thống không gọi LLM để giảm nguy cơ hallucination.

### 7.4. Những phần RAG chưa hoàn thiện

Kiến trúc mục tiêu có định hướng:

- Multi-query 3–5 biến thể câu hỏi.
- BM25 trên text chunk trong PostgreSQL.
- Reciprocal Rank Fusion giữa dense và sparse.
- Cross-encoder reranking.
- Context expansion theo chunk lân cận.
- Benchmark và calibration threshold.

Nhưng theo trạng thái mã nguồn và báo cáo tiến độ hiện tại:

- BM25 chưa hoàn chỉnh.
- RRF chưa hoàn chỉnh.
- Reranker chưa hoàn chỉnh.
- Multi-query chưa hoàn chỉnh.
- Evaluation set và benchmark thật chưa đầy đủ.
- Persist chunk PostgreSQL chưa hoàn tất trong ingestion thực tế.

Khi báo cáo, nên gọi đây là **RAG dense retrieval có citation và guardrail**, đồng thời nói hybrid RAG là hướng phát triển tiếp theo.

---

## 8. Kiểm thử và bằng chứng hiện có

Các bằng chứng đã được ghi nhận trong báo cáo tiến độ:

- API unit tests: 18 test pass.
- API integration PostgreSQL: đã có test tenant listing và test database từ chối cross-tenant uploader.
- AI vector store tests: 5 test pass.
- Ruff check và format check: pass.
- Frontend lint: pass.
- Frontend TypeScript typecheck: pass.
- Frontend production build: pass.
- ERD và tài liệu tenant isolation đã có.
- App shell và responsive CSS đã có trong phạm vi hiện tại.

Các kiểm tra chưa đầy đủ:

- Migration rollback trên database test đúng credential chưa chạy.
- Composite-FK integration test chưa bao phủ toàn bộ các quan hệ.
- Benchmark reranker/Chroma/Groq thật chưa hoàn thiện.
- Test frontend concurrent refresh chưa hoàn thành.
- Independent security review chưa hoàn thành.
- Browser end-to-end evidence đầy đủ chưa hoàn thành.

---

## 9. Đánh giá hiện trạng theo mức độ hoàn thành

### Đã xây dựng tốt

- Kiến trúc multi-tenant.
- PostgreSQL schema và migration nền tảng.
- User, tenant, role và active state.
- Argon2 password hashing.
- JWT access token.
- Refresh token cookie, rotation và revoke.
- OTP password reset flow.
- Invite và member management ở API.
- Upload/list/detail/delete document.
- Quota document và storage.
- PDF extraction và vector ingestion.
- Chroma tenant filtering.
- User-private chat sessions.
- Citation response ở mức filename/page/excerpt.
- React frontend cho các luồng chính.
- Các kiểm thử unit/integration nền tảng.

### Đã có nền tảng nhưng cần hardening

- Cleanup vector khi xóa hoặc ingestion thất bại.
- Startup recovery cho document đang processing.
- Transaction concurrency trong quota và member admin.
- End-to-end invite registration.
- Browser verification với backend thật.
- Production SMTP và secret configuration.
- Error handling và observability khi Groq/Chroma lỗi.

### Chưa hoàn thiện hoặc chưa nên tuyên bố là hoàn thành

- Hybrid retrieval BM25 + dense.
- Reciprocal Rank Fusion.
- Cross-encoder reranking đã benchmark.
- Multi-query retrieval.
- Evaluation dataset và các chỉ số Recall@k/Hit@k.
- Calibration threshold dựa trên dữ liệu đo thật.
- Full production release review.

---

## 10. Các điểm cần chuẩn bị trước khi báo cáo với thầy

### Cách mô tả sản phẩm

Có thể nói:

> “Em đã xây dựng được nền tảng Docite theo mô hình multi-tenant SaaS. Hệ thống đã có authentication, phân quyền, database tenant-safe, quản lý tài liệu PDF, ingestion tạo embedding, dense retrieval bằng ChromaDB và chat có citation. Phần tiếp theo em đang hoàn thiện là hybrid retrieval, reranking và đánh giá định lượng chất lượng RAG.”

### Cách giải thích tại sao cần `tenant_id`

`tenant_id` là ranh giới dữ liệu của từng tổ chức. Nó được lấy từ JWT đã xác thực, không lấy từ form hay query của client. Tất cả bảng dữ liệu sở hữu bởi tenant, đường dẫn file và metadata vector đều gắn tenant ID.

### Cách giải thích vì sao cần composite foreign key

Chỉ có foreign key `document_id` là chưa đủ. Nếu document ID và tenant ID bị tách rời, có thể vô tình tạo quan hệ giữa một chunk hoặc uploader của tenant này với document của tenant khác. Composite foreign key buộc cả hai giá trị phải khớp cùng nhau tại database.

### Cách giải thích Argon2 và SHA-256

- Argon2 dùng cho mật khẩu vì password cần một thuật toán chậm, tốn tài nguyên để chống brute-force.
- SHA-256 dùng để hash các token ngẫu nhiên như refresh token, invite code và OTP, nhằm database không cần lưu giá trị bí mật gốc.
- Không dùng SHA-256 đơn giản để hash password.

### Cách demo nên chuẩn bị

1. Đăng ký một tổ chức và tài khoản admin.
2. Đăng nhập và giải thích access token/refresh cookie.
3. Tạo invite member.
4. Upload một PDF.
5. Chờ status từ processing sang ready.
6. Đặt câu hỏi có câu trả lời trong tài liệu.
7. Chỉ ra filename, page number và excerpt trong citation.
8. Đặt câu hỏi không có trong tài liệu để minh họa no-source refusal.
9. Đăng nhập user khác và chứng minh không đọc được chat session của user đầu tiên.
10. Nếu có thể, tạo hai tenant và chứng minh tenant này không thấy document/vector của tenant kia.

---

## 11. Rủi ro và việc cần làm tiếp theo

1. **Cần đồng bộ database trước khi demo:** repository có migration đến `20261101_0005`, nhưng báo cáo tiến độ ghi nhận database test trước đó mới ở head `20261030_0002`. Cần chạy upgrade head trên database test/disposable và xác nhận trạng thái thực tế.
2. **Cần hoàn thiện persist chunk vào PostgreSQL:** nếu không, bảng `chunks` mới chỉ là nền tảng schema, chưa cung cấp BM25 thực tế.
3. **Cần cleanup nhất quán:** khi xóa document hoặc ingestion thất bại, phải chắc chắn cả PostgreSQL chunk, Chroma vector, file và quota được xử lý đồng bộ.
4. **Cần bật cấu hình production đúng:** secret key cố định an toàn, SMTP thật, cookie Secure, CORS origin cụ thể và Groq API key không commit vào repository.
5. **Cần benchmark AI:** chưa nên tuyên bố chất lượng retrieval/reranking bằng số liệu nếu chưa có benchmark và evaluation set.
6. **Cần kiểm thử end-to-end:** unit test hiện có chứng minh các thành phần, nhưng chưa thay thế hoàn toàn cho walkthrough trên database và browser thật.

---

## 12. Kết luận

Đến thời điểm hiện tại, Docite đã vượt qua giai đoạn tạo skeleton và đã hình thành một hệ thống có cấu trúc rõ ràng. Phần đã xây dựng không chỉ là giao diện minh họa mà gồm cả backend, database, migration, authentication, phân quyền, tenant isolation, file storage, PDF processing, vector store và chat API.

Đóng góp kỹ thuật nổi bật của hệ thống là thiết kế bảo mật nhiều lớp: mật khẩu dùng Argon2, token chỉ lưu hash, JWT mang tenant context, refresh token có rotation, OTP có giới hạn và thời hạn, database dùng composite foreign key, còn ChromaDB bắt buộc tenant metadata filter.

Mức độ phù hợp nhất để mô tả hiện trạng là:

> **Docite đã có nền tảng SaaS hỏi đáp tài liệu đa tenant và một vertical slice RAG dense retrieval hoạt động; hệ thống đang ở giai đoạn hoàn thiện các thành phần retrieval nâng cao, kiểm thử định lượng và hardening để tiến tới production.**

Không nên mô tả hệ thống hiện tại là đã hoàn thiện toàn bộ hybrid RAG hoặc production-ready, vì BM25, fusion, reranking, benchmark và một số kiểm thử end-to-end vẫn còn là phần tiếp theo.
