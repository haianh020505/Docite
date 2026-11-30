# Phân quyền giao diện workspace — design

## Intent
Điều chỉnh giao diện theo role để member chỉ truy cập được các chức năng phù hợp, đồng thời giữ “Kho tài liệu” ở chế độ chỉ đọc tối giản.

## Goals
- Ẩn hoàn toàn “Thành viên & mã mời” khỏi sidebar và mobile navigation của member.
- Chặn member truy cập trực tiếp `/app/members` bằng cách chuyển về `/app/chat`.
- Member vẫn xem được kho tài liệu, nhưng chỉ thấy tên và trạng thái (`ready`, `processing`, `failed`), cùng tìm kiếm/lọc cơ bản.
- Admin giữ nguyên giao diện và khả năng upload/xóa/quản trị quota.
- Giữ nguyên backend authorization; UI không được xem là lớp bảo mật duy nhất.

## Non-goals
- Không thay đổi API, database, quyền backend hoặc dữ liệu tài liệu.
- Không thêm quyền mới, download tài liệu, hoặc thay đổi luồng Chat.
- Không lọc bỏ tài liệu `processing`/`failed`; member vẫn thấy tên và trạng thái của chúng.

## Constraints
Role lấy từ session đã xác thực. Route guard chỉ là trải nghiệm bổ sung; API tiếp tục bảo vệ endpoint members/invites và thao tác upload/xóa.

## Approaches
1. **UI role-aware tại AppShell và DocumentsPage (đã chọn):** lọc menu theo session, redirect route members trong shell, và render hai chế độ tài liệu trong cùng page. Ít thay đổi, tái sử dụng API hiện tại.
2. Tạo layout/route guard riêng cho admin: rõ ràng hơn nhưng thêm abstraction không cần thiết cho hai role.
3. Ẩn toàn bộ kho với member: không phù hợp quyết định muốn member kiểm tra trạng thái nguồn tài liệu.

## Implementation decisions
- `AppShell` nhận role từ session, tạo navigation theo role và redirect member khỏi `/app/members`.
- `DocumentsPage` giữ API list hiện tại; với member ẩn quota, upload, thông tin dung lượng/ngày và thao tác xóa, nhưng giữ tên, trạng thái, tìm kiếm và lọc.
- `MembersPage` không cần là lớp bảo vệ chính; member không được render tới page khi guard hoạt động.
- Bổ sung kiểm tra frontend phù hợp (lint/typecheck/build); nếu có test page/navigation sẵn thì cập nhật tối thiểu.

## Builder decisions
- Dùng redirect trong `AppShell` thay vì thêm component guard riêng để tránh abstraction mới.
- Giữ filter trạng thái hiện tại nhưng sửa giá trị nếu cần khớp enum dữ liệu thật (`ready`, `processing`, `failed`) trong lúc thay đổi.
