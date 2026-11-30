# Đánh giá đồng bộ trạng thái — 2026-11-03

## Phạm vi và phương pháp
- Dùng UI/UX Pro Max (truy vấn `status badge contrast consistency`) và Taste, bộ quy tắc dành cho app screens.
- Giữ thiết kế Docite và badge RAG hiện có; không tạo hướng mỹ thuật mới.
- Câu hỏi của giao diện: tài liệu đã sẵn sàng chưa, tài khoản còn hoạt động không, mã mời còn dùng được không?
- Kiểm tra giao diện thật trên Vite local bằng Playwright, với API giả lập chỉ trong browser audit: 2 thành viên, 4 trạng thái mã mời, 3 trạng thái tài liệu. Không tạo/sửa dữ liệu backend.
- Đã xem 9 ảnh ở 1440, 768 và 390px, cộng ảnh thành viên mobile sau khi cuộn.
- Taste lint đã chạy. Taste inspector độc lập không chạy trên trang xác thực vì không có tùy chọn nạp session/mock; thay bằng Playwright đo DOM và xem ảnh theo cùng ba độ rộng. Đây không phải báo cáo inspector hoặc chứng nhận WCAG toàn ứng dụng.

## Thay đổi
- Dùng lại `.docite-status` của tài liệu cho cả thành viên và mã mời, desktop/mobile.
- Hoạt động: xanh; vô hiệu hóa/đã dùng: trung tính; hết hạn: vàng; thu hồi: đỏ.
- Mã hết hạn dùng biến thể warning tĩnh, không kế thừa animation của tài liệu đang xử lý.
- Bỏ chấm có vòng sáng và opacity tên/email của phiên bản trước; xóa CSS invite-status không còn dùng.
- Đổi tiêu đề cột tài liệu thành “Trạng thái”.
- Không thay đổi API, quyền truy cập, thao tác quản trị hoặc cách xác định trạng thái.

## Kết quả UI/UX Pro Max
- Tính nhất quán: cùng padding, bo góc, viền, chấm 6px và font trên ba nhóm dữ liệu.
- Có nhãn chữ đầy đủ, không chỉ dựa vào màu. Badge không giả làm nút.
- Màu lấy từ token hiện có, không thêm bảng màu riêng.
- Tương phản tính từ màu computed, pha nền alpha trên hai nền sáng #ffffff/#f8f8fc: xanh >=5.35:1, trung tính >=7.07:1, vàng >=4.69:1, đỏ >=5.70:1. Đây là phép kiểm tra các badge tĩnh trên nền sáng, không bao gồm mọi hiệu ứng nền/animation.
- Ở cả 9 tổ hợp màn hình/độ rộng, đủ số badge mong đợi, nhãn không tràn chính badge và không có overflow ngang toàn trang.
- Bộ lọc thành viên vô hiệu hóa trả đúng một hàng; đổi lại tất cả trả hai hàng.
- Mobile: hàng cuối đọc được khi cuộn xuống cuối trang, phía trên thanh điều hướng cố định.

## Kết quả Taste và vấn đề còn lại
1. **Ưu tiên cao — tablet 768px:** ô tìm thành viên chồng lên bộ lọc vai trò; sidebar chiếm nhiều chiều rộng. Bảng cần cuộn ngang để đọc các cột phải. Đây là layout đã có, chưa sửa trong task đồng bộ trạng thái. Ảnh: `status-members-768.png`.
2. **Ưu tiên vừa — chữ badge 11px:** đúng mẫu RAG hiện tại nhưng hơi nhỏ trên điện thoại. Nếu chỉnh tiếp, nên tăng font của lớp chung lên 12px để cả ba màn hình cùng thay đổi.
3. **Ưu tiên thấp — trang mã mời:** Taste lint báo FAIL vì gradient sẵn có ở khối tạo mã (`MembersPage.tsx:238`). Không phải gradient của badge mới; chưa tự ý thiết kế lại khối này.
4. Taste lint còn WARN về 5 dấu gạch dài. Phần lớn là dấu “—” biểu diễn dữ liệu không có và dấu phân cách vai trò; giữ vì có ý nghĩa, không phải trang trí.
5. Animation pulse của tài liệu đang xử lý được giữ nguyên; chưa kiểm tra tương phản ở toàn bộ chu kỳ. Mã mời và thành viên không có animation.

## Kiểm tra kỹ thuật
- `npm run build`: PASS (TypeScript + Vite).
- ESLint hai trang: 0 lỗi, 1 cảnh báo sẵn có về dependency `refresh` của useEffect trong MembersPage.
- `git diff --check` cho CSS: không có lỗi whitespace.
- Console ở lần kiểm tra cuối: 0 lỗi.
- Chưa kiểm thử backend thực, thao tác thu hồi/vô hiệu hóa thật, screen reader hoặc toàn bộ keyboard navigation.

## Ảnh
- `status-members-{1440,768,390}.png`
- `status-invites-{1440,768,390}.png`
- `status-documents-{1440,768,390}.png`
- `status-members-390-scrolled.png`

## Kết luận
Phần trạng thái đã đồng bộ với mẫu RAG và phân biệt rõ ý nghĩa bằng màu lẫn chữ. Desktop rõ ràng, mobile không mất nhãn. Không kết luận toàn bộ UI đạt: layout bộ lọc tablet và cỡ chữ nhỏ vẫn nên được xử lý ở bước tiếp theo.

