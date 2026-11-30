# Quản lý lịch sử chat — design

## Intent

Cho phép mỗi người dùng tự quản lý lịch sử chat của chính họ theo trải nghiệm quen thuộc kiểu ChatGPT, nhưng vẫn giữ ranh giới riêng tư tuyệt đối theo `user_id` và `tenant_id`.

## Goals

- Hiển thị ô tìm kiếm lịch sử theo tên cuộc trò chuyện.
- Khi hover hoặc focus một chat item, hiển thị nút `...`.
- Nút `...` mở menu nhỏ cạnh chat item, có icon nét mảnh và các nhóm được ngăn bằng divider theo phong cách ảnh mẫu.
- Menu trong phạm vi phiên này chỉ có:
  - `Đổi tên`
  - `Xóa`
- `Xóa` dùng màu cảnh báo đỏ; các mục Pin, Lock chat, Share, Archive, Move to project không được hiển thị vì chưa có yêu cầu/backend tương ứng.
- Đổi tên mở form popup căn giữa màn hình.
- Xóa mở popup xác nhận căn giữa màn hình.
- Chat được quản lý hoàn toàn riêng theo người sở hữu; admin không được xem hoặc thao tác trên chat của member.
- Tên được đổi thủ công không bị ghi đè bởi câu hỏi mới.

## Non-goals

- Không thêm Pin, Lock chat, Share, Archive, Move to project.
- Không cho phép admin xem chat của người dùng khác trong cùng tổ chức.
- Không thay đổi cơ chế tenant isolation hiện có.
- Không tạo thêm thư viện UI hoặc dependency mới.
- Không thay đổi compact history trên landing page.

## Constraints

- Mọi endpoint thao tác chat phải kiểm tra đồng thời `session_id`, `user_id` từ JWT và `tenant_id` từ dependency xác thực.
- Truy cập chat của user khác trả `404`, phù hợp với quy ước riêng tư hiện tại.
- Xóa session phải giữ cascade xóa message hiện có.
- Chuỗi giao diện giữ convention tiếng Việt: `Đổi tên`, `Xóa`, `Hủy`.
- Nút hành động phải dùng được bằng keyboard và touch; click nút/menu không được chọn lại chat.
- Native `<dialog>` hiện có được tái sử dụng và CSS phải chỉ rõ căn giữa bằng `margin: auto`.

## Approaches

1. **Menu hành động cạnh từng chat item (đã chọn):** thêm nút ellipsis khi hover/focus, mở menu nhỏ gần item, sau đó mới mở form đổi tên hoặc popup xóa. Đây là cách gần nhất với ảnh mẫu và không làm danh sách bị nhiều popup.
2. Mở thẳng popup khi bấm ellipsis: ít trạng thái hơn nhưng không giống interaction trong ảnh mẫu và khó mở rộng thêm hành động sau này.
3. Menu dùng thư viện dropdown mới: có behavior accessibility sẵn nhưng thêm dependency và không cần thiết vì project đã có React/CSS/native dialog.

## Implementation decisions

- `ConversationHistory` quản lý menu đang mở và lọc danh sách theo title; chỉ bật controls khi không ở `compact` mode.
- Menu dùng các icon đã có trong `lucide-react`: `MoreHorizontal`, `Pencil`, `Trash2`; icon xóa và chữ xóa dùng màu đỏ.
- Menu được render ngay cạnh item, có divider giữa nhóm hành động nếu cần giữ bố cục kiểu ảnh mẫu; trong phiên bản tối thiểu chỉ nhóm Đổi tên và Xóa.
- `ChatPage` giữ state dialog, gọi API rename/delete và cập nhật state cục bộ sau khi server thành công.
- Sau khi xóa chat đang chọn, chọn chat còn lại đầu tiên; nếu không còn chat, giữ trạng thái rỗng.
- Backend thêm `PATCH /v1/chat/sessions/{session_id}` và `DELETE /v1/chat/sessions/{session_id}` dùng `_get_owned_session`.
- `chat_sessions.title_manually_set` mặc định `false`; endpoint rename đặt `true`, send-message chỉ tự cập nhật title khi cờ này là `false`.
- Validation title: trim, không rỗng, tối đa 200 ký tự.

## Builder checklist

- Cập nhật model và Alembic migration.
- Bổ sung schema/validation và endpoint backend.
- Bổ sung integration tests cho ownership, rename, delete và cascade.
- Bổ sung frontend API functions, menu, search, rename dialog và delete flow.
- Cập nhật contract docs.
- Chạy API tests/checks và frontend lint/typecheck/build; kiểm tra browser desktop.
