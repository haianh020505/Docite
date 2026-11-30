# Kịch bản Demo Docite (Báo cáo Tiến độ Đồ án với Giảng viên Hướng dẫn)

* **Thời lượng dự kiến:** 8 – 10 phút.
* **Mục tiêu:** Trình bày rõ ràng những gì **đã làm được** (Giao diện người dùng, Cơ sở dữ liệu, Logic nghiệp vụ, Phân quyền, Quản trị tài liệu & Quota, Trải nghiệm hỏi đáp) và **cách thức thực hiện** (Quyết định kỹ thuật, kiến trúc hệ thống), đồng thời xác định ranh giới rõ ràng với phần AI Pipeline đang tiếp tục phát triển.

---

## I. Chuẩn bị trước buổi Demo

1. **Khởi động dịch vụ:**
   - PostgreSQL 16 local (`docite` database).
   - Backend API: `cd apps/api; .venv\Scripts\Activate.ps1; uvicorn app.main:app --reload`.
   - Frontend Web: `cd apps/web; npm run dev`.
2. **Dữ liệu demo:**
   - Chuẩn bị 2 tài khoản: 1 tài khoản **Admin** (đã có sẵn 1-2 tài liệu PDF mẫu) và 1 tài khoản **Member** (để đối chiếu phân quyền).
   - Chuẩn bị 1 file PDF dung lượng nhỏ (< 5 MB) để thử thao tác upload.

---

## II. Timeline trình bày

```mermaid
flowchart LR
    A["1. Giới thiệu (1p)"] --> B["2. Auth & Multi-tenancy (2p)"]
    B --> C["3. Thành viên & Mã mời (2p)"]
    C --> D["4. Kho tài liệu & Quota (2p)"]
    D --> E["5. Chat & Lazy Creation (1.5p)"]
    E --> F["6. Tổng kết & Kế hoạch AI (1.5p)"]
```

---

## III. Kịch bản chi tiết từng phần

### 1. Giới thiệu bài toán & Mục tiêu đồ án (1 phút)

* **Thao tác:** Mở trang chủ hoặc màn hình tổng quan ứng dụng.
* **Lời nói:**
  > *"Thưa thầy, hệ thống **Docite** là nền tảng SaaS hỗ trợ hỏi đáp trên tài liệu nội bộ dành cho các tổ chức doanh nghiệp hoặc nhóm nghiên cứu.*  
  > *Giai đoạn vừa qua, em tập trung xây dựng hoàn chỉnh **nền tảng hệ thống (Application & Platform Core)**: bao gồm kiến trúc Đa người thuê (Multi-tenant) cách ly dữ liệu, hệ thống xác thực và bảo mật tài khoản, phân quyền quản trị (RBAC), quản lý kho tài liệu có kiểm soát hạn mức (Quota), và giao diện hỏi đáp hội thoại.*  
  > *Phần xử lý AI chuyên sâu (chunking, vector embedding, mô hình ngôn ngữ lớn) là giai đoạn tiếp theo đang được phát triển. Hôm nay em xin phép demo các module chức năng và logic nghiệp vụ đã chạy hoàn chỉnh."*

---

### 2. Xác thực, Đăng nhập & Không gian Tổ chức (2 phút)

* **Thao tác:**
  1. Mở màn hình Đăng ký/Đăng nhập (`/auth`).
  2. Giới thiệu 3 luồng: Đăng nhập, Tạo tổ chức mới, Tham gia bằng mã mời.
  3. Đăng nhập bằng tài khoản Admin $\rightarrow$ Chỉ tên Tổ chức ở thanh Sidebar.
  4. Giới thiệu tính năng Quên mật khẩu / Đặt lại mật khẩu với ô nhập mã OTP (6 chữ số).
* **Giải thích logic cho Thầy:**
  > *"Về mặt kiến trúc và bảo mật:*  
  > *- **Cách ly dữ liệu (Tenant Isolation):** Mỗi tổ chức có một `tenant_id` riêng biệt. Mọi bảng trong database (PostgreSQL) đều gắn chặt với `tenant_id`. API trích xuất ID này trực tiếp từ Access Token đã ký, tuyệt đối không nhận qua URL hay request body để chống giả mạo.*  
  > *- **Cơ chế Token:** Hệ thống kết hợp **JWT Access Token** ngắn hạn (15 phút) và **Refresh Token Rotation** dài hạn (7 ngày). Refresh token được băm SHA-256 lưu trong DB và gửi qua HttpOnly Cookie. Phía frontend dùng Web Locks API để đồng bộ refresh giữa các tab trình duyệt, tránh xung đột token khi mở nhiều tab.*  
  > *- **Bảo mật thao tác:** Các luồng nhạy cảm như Quên mật khẩu và Đổi mật khẩu đều bắt buộc xác thực qua mã OTP."*

---

### 3. Quản trị Thành viên & Hệ thống Mã mời (2 phút)

* **Thao tác:**
  1. Vào menu **"Thành viên & mã mời"** (`/app/members`).
  2. **Tab Mã mời:**
     - Bấm **"Tạo mã mời"**: chọn vai trò (Member hoặc Admin), chọn loại mã dùng nhiều lần $\rightarrow$ Tạo mã.
     - Thao tác: Bấm nút Ẩn/Hiện mã (Eye icon), Copy mã mời.
  3. **Mở tab ẩn danh (Incognito):** Vào `/auth` $\rightarrow$ Chọn tab "Tham gia bằng mã mời" $\rightarrow$ Dán mã, đăng ký thành viên mới $\rightarrow$ Vào hệ thống thành công.
  4. **Quay lại tab Admin - Tab Thành viên:**
     - Thấy thành viên mới xuất hiện.
     - Thử tìm kiếm theo email, lọc vai trò.
     - Mở action menu (3 chấm): thử đổi vai trò Member $\leftrightarrow$ Admin, hoặc Vô hiệu hóa (Deactivate)/Kích hoạt lại (Reactivate).
* **Giải thích logic cho Thầy:**
  > *"Ở module này, em giải quyết các bài toán:*  
  > *- **Mã mời thông minh:** Phân tách rõ ràng giữa **Mã mời Admin** (chỉ dùng 1 lần để bảo mật cấp quyền) và **Mã mời Member** (dùng chung được nhiều lần trong 7 ngày, có bộ đếm lượt tham gia) giúp tổ chức dễ dàng mời hàng loạt nhân viên.*  
  > *- **Bảo mật lưu trữ:** Mã mời được mã hóa Fernet (`code_ciphertext`) trong database để Admin xem lại được khi cần, đồng thời lưu `code_hash` để tra cứu nhanh khi đăng ký.*  
  > *- **Quản lý vòng đời thành viên:** Hỗ trợ Deactivate (soft-delete) để tạm khóa quyền truy cập mà vẫn bảo lưu lịch sử và email, tránh việc tái đăng ký trái phép."*

---

### 4. Kho Tài liệu & Kiểm soát Hạn mức Quota (2 phút)

* **Thao tác:**
  1. Vào menu **"Tài liệu"** (`/app/documents`).
  2. Với quyền **Admin**:
     - Chỉ thanh Quota hiển thị: `Số tài liệu: X/20`, `Dung lượng: Y MB / 200 MB`.
     - Kéo thả tải lên 1 tệp PDF $\rightarrow$ Tệp xuất hiện trong danh sách kèm dung lượng, ngày tải và trạng thái.
     - Bấm Xóa tệp $\rightarrow$ Hộp thoại Confirm xuất hiện $\rightarrow$ Xác nhận xóa $\rightarrow$ Quota dung lượng tự động hoàn lại.
  3. Với quyền **Member** (tab ẩn danh):
     - Mở trang Tài liệu: Cho thầy thấy giao diện tự động ẩn nút Upload, ẩn nút Xóa và ẩn thanh Quota. Member chỉ có quyền đọc danh sách và tìm kiếm.
* **Giải thích logic cho Thầy:**
  > *"Về phần quản lý tài liệu:*  
  > *- **Kiểm soát Quota nghiêm ngặt:** Hệ thống giới hạn tối đa 20 tài liệu/tổ chức, tổng 200 MB và mỗi tệp không quá 20 MB. Nếu vi phạm, API từ chối ngay lập tức (HTTP 413).*  
  > *- **Chống trùng lặp:** Hệ thống tính toán mã băm SHA-256 (`content_hash`) của tệp trước khi lưu. Nếu tải lên tệp trùng nội dung trong cùng một tổ chức, hệ thống sẽ cảnh báo trùng lặp (HTTP 409).*  
  > *- **Lưu trữ an toàn:** Tệp được lưu theo đường dẫn phân cấp `uploads/{tenant_id}/{doc_id}.pdf` trên máy chủ.*  
  > *- **Phân quyền giao diện (Role-based UI):** Member chỉ có quyền xem (Read-only) để kiểm tra nguồn dữ liệu của tổ chức, không được can thiệp vào tài nguyên."*

---

### 5. Giao diện Hỏi đáp & Khởi tạo trễ (Lazy Chat Creation) (1.5 phút)

* **Thao tác:**
  1. Vào menu **"Hỏi đáp"** (`/app/chat`).
  2. Bấm nút **"Cuộc trò chuyện mới"**:
     - Nhấn mạnh với Thầy: Trong danh sách bên trái không xuất hiện phiên chat rác nào.
     - Khung chat hiển thị trạng thái màn hình chờ (welcome state) sẵn sàng nhận câu hỏi.
  3. Nhập câu hỏi đầu tiên $\rightarrow$ Gửi:
     - Phiên chat mới tự động được tạo trên backend và lấy nội dung câu hỏi đầu làm tiêu đề cuộc trò chuyện.
  4. Mở menu phiên chat: Đổi tên cuộc trò chuyện, hoặc Xóa cuộc trò chuyện.
* **Giải thích logic cho Thầy:**
  > *"Ở màn hình Chat, em chú trọng tối ưu trải nghiệm người dùng:*  
  > *- **Cơ chế Khởi tạo trễ (Lazy Creation):** Thay vì tạo ngay một record rỗng trong database khi người dùng bấm 'Mới', hệ thống giữ ở trạng thái nháp. Chỉ khi tin nhắn đầu tiên được gửi đi, phiên chat mới được tạo thật. Điều này loại bỏ hoàn toàn các cuộc trò chuyện rác rỗng.*  
  > *- **Quyền riêng tư tuyệt đối:** Cuộc trò chuyện thuộc quyền sở hữu riêng của từng `user_id`. Kể cả Admin của tổ chức cũng không thể đọc hay can thiệp vào lịch sử chat của thành viên khác.*  
  > *- **Khung giao diện:** Đã hỗ trợ đầy đủ bong bóng tin nhắn, trạng thái chờ phản hồi, và sẵn sàng hiển thị trích dẫn nguồn (tên file, số trang)."*

---

### 6. Cài đặt Tài khoản & Kế hoạch Tiếp theo (1.5 phút)

* **Thao tác:** Mở menu Avatar $\rightarrow$ Chọn **"Cài đặt"** (`/app/settings`) $\rightarrow$ Cho xem giao diện đổi tên hiển thị và đổi mật khẩu có xác thực OTP.
* **Lời nói kết luận:**
  > *"Tổng kết lại, đến thời điểm hiện tại em đã hoàn thành toàn bộ khung ứng dụng nền tảng (Frontend, Backend API, Database, Quản trị, Phân quyền và Bảo mật).*  
  > *Giai đoạn tiếp theo, em sẽ tập trung vào pipeline AI cốt lõi:*  
  > *1. Bóc tách nội dung PDF theo trang bằng PyMuPDF.*  
  > *2. Phân đoạn văn bản (Chunking) tối ưu theo context window của mô hình nhúng.*  
  > *3. Đánh chỉ mục vector bằng FastEmbed và ChromaDB (áp dụng bắt buộc bộ lọc `tenant_id`).*  
  > *4. Tích hợp mô hình ngôn ngữ lớn (Groq LLM) để sinh câu trả lời có trích dẫn trang cụ thể và cơ chế từ chối khi không có nguồn dữ liệu."*

---

## IV. Bảng đối đáp các câu hỏi phản biện của Giảng viên

| Câu hỏi của Thầy | Cách trả lời trọng tâm |
|---|---|
| **"Tại sao phần upload hiện trạng thái mà chưa thấy sinh câu trả lời AI?"** | *"Dạ, hiện tại em đã làm xong toàn bộ luồng quản lý file, kiểm tra quota, lưu trữ và metadata trên database. Phần AI pipeline (chunking, embedding, vector search) là đầu việc của giai đoạn tiếp theo nên hôm nay em báo cáo đúng phạm vi nền tảng ứng dụng đã hoàn thiện ạ."* |
| **"Hai tổ chức khác nhau có nguy cơ thấy dữ liệu của nhau không?"** | *"Dạ không. Mọi bảng trong CSDL đều có cột `tenant_id`. Khi truy vấn, API lấy `tenant_id` từ chữ ký JWT của phiên đăng nhập chứ không nhận qua tham số người dùng gửi lên. Do đó việc cách ly dữ liệu được đảm bảo an toàn từ tầng truy vấn database."* |
| **"Tại sao mã mời lại chia thành 1 lần và nhiều lần?"** | *"Dạ, mã Admin cấp quyền quản trị tối cao nên bắt buộc dùng 1 lần để chống lộ lọt. Còn mã Member cho phép dùng chung nhiều lần trong 7 ngày để Admin có thể gửi vào nhóm nội bộ cho nhiều nhân viên cùng tham gia mà không phải sinh từng mã thủ công."* |
| **"Xử lý thế nào nếu người dùng cố tình tải lên file độc hại hoặc file trùng?"** | *"Dạ, API kiểm tra đuôi file và header (.pdf), giới hạn kích thước tối đa 20 MB, đồng thời băm SHA-256 nội dung để chặn tải lên các file trùng lặp trong cùng tổ chức."* |

---

## V. Những điều cần tránh khi demo

1. **Tuyệt đối không nói rằng AI đã hoàn thành:** Nếu Thầy hỏi về RAG/Chunking, trả lời rõ ràng rằng repository đã có cấu trúc định hướng nhưng em chưa hoàn thiện và chưa đánh giá độ chính xác, nên chưa đưa vào báo cáo hoàn thành lần này.
2. **Không cố bấm gửi câu hỏi để mong đợi AI trả lời:** Tập trung demo giao diện chat, cơ chế lazy creation, đổi tên, xóa phiên chat và quyền riêng tư session.
3. **Thao tác dứt khoát:** Làm đúng theo thứ tự kịch bản, nói trước khi bấm nút để Thầy hiểu ý nghĩa nghiệp vụ thay vì chỉ nhìn lướt qua màn hình.

