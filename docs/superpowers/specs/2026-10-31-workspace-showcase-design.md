# Thiết kế: Đồng bộ Showcase và Workspace

## Ý định
Sửa Interactive Product Showcase để mô phỏng đúng quy trình tải tài liệu → tạo chat → nhập/gửi câu hỏi → trả lời có trích dẫn, đồng thời giảm nguy cơ giao diện Showcase lệch khỏi sản phẩm thật. Thành công khi các trạng thái hiển thị tuần tự, input chỉ chứa bản nháp khi đang gõ, nguồn liên quan xuất hiện ngay khi câu trả lời có citation, các nhóm điều khiển có khoảng cách rõ ràng, và con trỏ ảo bám đúng phần tử DOM khi responsive.

## Mục tiêu
- Chuẩn hóa các mảnh UI dùng chung trong `apps/web/src/components/workspace/`, trước hết là shell/sidebar, chat thread, dropzone, citation chip và related-sources panel.
- Giữ API/backend và luồng dữ liệu hiện có; không thay đổi tenancy hay hợp đồng API.
- Showcase dùng cùng presentational components với Chat/Documents thật, chỉ khác dữ liệu và callback.
- Dùng `data-showcase-target` với tên ổn định: `dropzone`, `explorer-file-row`, `explorer-open-btn`, `new-chat-btn`, `chat-input`, `chat-send-btn`, `citation-chip`.
- Đo tâm phần tử bằng `getBoundingClientRect()` so với container Showcase; con trỏ dùng một SVG duy nhất, `translate3d`, transition mượt và trạng thái click.
- Sửa timeline để tin nhắn user chỉ xuất hiện sau khi gửi, input được xóa ngay lúc gửi, loading trả lời kéo dài khoảng 0.7 giây, citation và related source xuất hiện đồng thời.
- Tách rõ tên file, dung lượng, badge trạng thái và quota; các toolbar/footer/nút dùng flex hoặc grid với `gap` và padding.

## Không làm
- Không viết lại toàn bộ app shell hoặc đổi router.
- Không thêm thư viện UI mới.
- Không biến showcase thành một bản sao có kết nối API thật; dữ liệu demo vẫn deterministic.
- Không thay đổi các quy tắc phân quyền, tenant isolation hoặc API.

## Chống mục tiêu
- Không dùng tọa độ phần trăm hoặc vị trí cursor tĩnh.
- Không giữ một component riêng cho Showcase nếu component tương ứng đã có ở giao diện thật.
- Không sửa bằng cách chỉ thêm margin ngẫu nhiên vào từng text node khi cấu trúc semantic còn thiếu.

## Ràng buộc hiện tại
- Frontend dùng React 19, TypeScript, Tailwind CSS 4 và CSS hiện có trong `apps/web/src/index.css`.
- `HeroSection.tsx` hiện chứa gần như toàn bộ state machine, explorer giả lập, cursor và workspace demo.
- `ChatPage.tsx`, `DocumentsPage.tsx`, `ChatInput.tsx`, `MessageBubble.tsx`, `CitationChip.tsx` là các điểm tái sử dụng hiện có.
- Component mới cần tương thích với CSS convention hiện tại và chuỗi tiếng Việt.

## Các hướng đã cân nhắc
1. **Chỉ sửa HeroSection:** ít file và nhanh, nhưng Showcase tiếp tục lệch giao diện thật; không đạt yêu cầu đồng bộ.
2. **Tách presentational workspace components, giữ container/state riêng:** được chọn vì cân bằng giữa đồng bộ UI, phạm vi thay đổi và khả năng kiểm thử. Container thật cấp dữ liệu API/mock; Showcase cấp timeline data.
3. **Viết lại toàn bộ app shell:** đồng bộ cao nhưng phạm vi/rủi ro lớn, không cần thiết cho 5 lỗi hiện tại.

## Thiết kế được chọn
- Tạo thư mục `components/workspace/` với các component nhỏ, không biết API: `WorkspaceShell`, `WorkspaceSidebar`, `ChatThreadView`, `DocumentDropzoneView`, `CitationChip` adapter hoặc props mở rộng, và `RelatedSourcesPanel`.
- Giữ các container `ChatPage`, `DocumentsPage`, `HeroSection` chịu trách nhiệm state, callback, dữ liệu demo/thật.
- Thêm `data-showcase-target` trực tiếp lên phần tử tương tác thật; ưu tiên ref lấy từ DOM query hoặc ref truyền vào, không ánh xạ target bằng tọa độ.
- Sửa `ChatInput` để hỗ trợ `data-showcase-target` cho input/send button khi ở demo, nhưng vẫn giữ hành vi thật.
- Trong Showcase, model hóa rõ các trạng thái `draftQuestion`, `sentQuestion`, `answer`, `citationOpen`, `relatedSourceVisible`; không dùng cùng một biến `question` cho cả input và message bubble.
- Related source hiển thị khi answer đã có citation, không phụ thuộc citation đã mở rộng; trạng thái active chỉ bật sau click chip.
- Explorer demo sử dụng các target name mới và layout semantic có `gap`.

## Kiểm thử và bằng chứng
- Chạy `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build` từ `apps/web/`.
- Nếu có test frontend phù hợp, bổ sung test cho target attributes và state transition; tối thiểu kiểm tra TypeScript/build.
- Kiểm tra thủ công/responsive Showcase ở các viewport hiện có nếu môi trường chạy được.

## Việc còn lại cho builder
Quyết định chi tiết cách phân chia props và CSS class trong `workspace/`, miễn là giữ đúng API công khai và các invariant trên; chọn cách kiểm thử component phù hợp với bộ công cụ hiện có; điều chỉnh duration cụ thể nếu cần để timeline không bị giật nhưng vẫn giữ thứ tự bắt buộc.
