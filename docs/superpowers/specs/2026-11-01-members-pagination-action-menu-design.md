# Members Pagination & Action Menu Design

**Date:** 2026-11-01

## Intent

Giúp trang `Thành viên & mã mời` dễ đọc khi danh sách lớn và làm popup thao tác thành viên rõ ràng, dễ quét hơn. Mỗi danh sách hiển thị tối đa 10 dòng trên một trang; bộ lọc thành viên vẫn chạy trước phân trang.

## Goals

- Phân trang danh sách thành viên với tối đa 10 member trên mỗi trang.
- Phân trang lịch sử mã mời với tối đa 10 invite trên mỗi trang.
- Giữ trạng thái trang hợp lệ khi dữ liệu, bộ lọc hoặc tìm kiếm thay đổi.
- Thay popup `...` hiện tại bằng dropdown menu có icon cho từng hành động.
- Giữ menu an toàn ở mép phải/mép dưới, dùng được bằng bàn phím và không bị clipping.
- Giữ nguyên API, tenant isolation, quyền admin, confirmation dialog và mobile card layout.

## Non-goals

- Không thêm server-side pagination hoặc query parameters mới ở backend.
- Không thêm dependency UI hoặc thư viện positioning.
- Không thay đổi dữ liệu invite, thêm `used_by`, migration hay endpoint mới.
- Không thay đổi quyền hạn thực tế của Admin/Member.

## Interaction Design

### Pagination

- Dùng constant frontend `PAGE_SIZE = 10`.
- Thành viên: lọc theo query/role/status trước, sau đó lấy slice của trang hiện tại.
- Invite history: lấy slice của danh sách invite theo trang hiện tại.
- Khi filter/search thay đổi, reset trang thành viên về 1.
- Khi reload hoặc thay đổi dữ liệu làm số trang hiện tại vượt quá tổng số trang, clamp về trang cuối hợp lệ.
- Hiển thị số kết quả hiện tại và tổng số kết quả; chỉ hiển thị thanh phân trang khi có nhiều hơn một trang.
- Nút Previous/Next có trạng thái disabled ở biên, accessible label tiếng Việt và focus state rõ ràng.
- Mobile vẫn dùng card cho member/invite; pagination dùng chung ở dưới danh sách và không tạo horizontal overflow.

### Member action dropdown — phương án A

Menu mở từ nút `...`, được render ngoài vùng table overflow bằng portal hoặc cơ chế tương đương đã có trong code.

Các mục:

- `Shield`: `Đặt thành Admin` — đổi role thành admin.
- `User`: `Đặt thành Member` — đổi role thành member.
- Divider.
- `UserRoundCheck`: `Kích hoạt lại` cho member inactive.
- `UserRoundX`: `Vô hiệu hóa` cho member active.

Mỗi mục có icon và text; không dùng màu làm chỉ báo duy nhất. Hành động vô hiệu hóa dùng text và styling danger tiết chế. Role change và deactivation tiếp tục đi qua confirmation dialog hiện có. Menu đóng sau khi chọn action hoặc khi click ngoài/Escape. Không hiển thị menu cho non-admin.

## Constraints

- User-visible strings dùng tiếng Việt theo convention hiện tại, ngoại trừ nhãn role `Admin`/`Member` đã có.
- Không expose tenant selector hoặc tenant data mới ở frontend.
- Không lưu plaintext invite code lịch sử.
- Giữ target touch đủ lớn và keyboard focus visible.
- Chỉ sửa frontend files liên quan, trừ khi verification chứng minh cần thay đổi khác.

## Implementation Direction

Giữ `MembersPage` làm nơi quản lý state. Thêm state trang cho invites và members, derived arrays `paginatedInvites`/`paginatedMembers`, cùng helper pagination nhỏ nếu cần. Tái sử dụng `MemberMenu` hiện có nhưng thay nội dung item bằng icon + text và giữ portal/collision-safe positioning vừa sửa. Dùng icon đã có từ `lucide-react`; không tạo abstraction mới nếu JSX hiện tại đủ rõ.

## Verification

- Lint, TypeScript check và production build.
- Browser walkthrough với 2 rows, 10 rows và hơn 10 rows.
- Member filter/search phải reset về trang 1.
- Invite history chuyển trang đúng và không hiển thị quá 10 rows.
- Menu ở row đầu/cuối và sát mép phải không bị clipping.
- Menu keyboard: mở bằng trigger, Escape đóng, focus trigger được giữ; icon không thay thế accessible text.
- Mobile không có page-level horizontal overflow.
