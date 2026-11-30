# Design: Tách tab thành viên và mã mời

## Intent
Giảm độ dài và mật độ của trang quản trị bằng cách tách hai mục có mục tiêu khác nhau thành hai tab trong cùng một route: quản lý mã mời và tra cứu/quản trị thành viên.

## Goals
- Giữ một mục sidebar và route hiện tại `/app/members`.
- Đổi tiêu đề thành `Thành viên & mã mời`.
- Có hai tab: `Mã mời` và `Thành viên (số lượng)`.
- Làm rõ vòng đời mã mời: đang hoạt động, đã dùng, đã hết hạn, đã thu hồi.
- Hiển thị ngày tạo và ngày hết hạn; hiển thị thời điểm dùng nếu API đã cung cấp.
- Có khu vực hiển thị mã một lần sau khi tạo, kèm nút sao chép.
- Tab thành viên có tìm kiếm theo email, lọc theo vai trò và trạng thái.
- Có menu thao tác thành viên cho các nghiệp vụ backend đã hỗ trợ.
- Giảm nhẹ khoảng cách phần header và tăng phân cấp giữa khu vực thao tác/dữ liệu.
- Giữ responsive mobile và khả năng truy cập bàn phím.

## Non-goals
- Không đổi route hoặc tách thêm mục sidebar.
- Không thêm search/filter/pagination server-side trong lần này.
- Không thêm migration lưu người sử dụng invite nếu backend hiện tại chưa expose dữ liệu đó.
- Không thêm bulk action, audit log hoặc phân quyền mới.

## Constraints
- Tái sử dụng API, kiểu dữ liệu và component/pattern hiện có.
- Filter frontend trên danh sách đã tải; chấp nhận giới hạn phù hợp tổ chức nhỏ.
- Không hiển thị plaintext mã mời sau lần tạo lại; chỉ mã vừa tạo mới có thể sao chép.
- Tenant identity và quyền admin tiếp tục do backend xác thực.

## Approach
Đã cân nhắc:
1. Hai tab + filter frontend: được chọn vì thay đổi nhỏ, phù hợp quy mô hiện tại và không cần migration/API mới.
2. Hai tab + filter/pagination server-side: tốt hơn cho tổ chức lớn nhưng vượt nhu cầu hiện tại.
3. Hai route/sidebar item: làm phân mảnh điều hướng và chưa cần thiết.

Chọn phương án 1 để giải quyết vấn đề UX ngay với ít thay đổi nhất. Khi quy mô tăng, có thể chuyển logic filter sang API mà không thay đổi mô hình hai tab.

## Implementation shape
- `MembersPage` giữ việc tải `backendInvites()` và `backendMembers()`; thêm state tab, query tìm kiếm và các bộ lọc.
- Tab `Mã mời` chứa generator, summary trạng thái và bảng/card responsive hiện có được chỉnh copy/cột/ngày/trạng thái.
- Tab `Thành viên` dùng bảng desktop và card mobile; search/filter áp dụng trước khi render.
- Menu thao tác dùng dialog xác nhận cho thao tác vô hiệu hóa; đổi vai trò dùng control rõ ràng và refresh dữ liệu sau khi thành công.
- Các trường invite chỉ hiển thị nếu API hiện tại có dữ liệu; không giả lập người sử dụng mã.

## Verification
- Frontend lint, TypeScript check và build.
- API tests hiện có không bị ảnh hưởng; bổ sung test frontend nếu project đã có harness phù hợp.
- Kiểm tra thủ công desktop và responsive mobile: chuyển tab, search/filter, tạo/copy/thu hồi mã, menu thành viên, empty/loading/error states.
