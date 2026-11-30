# Kịch bản demo Docite: phần ứng dụng đã hoàn thành

**Thời lượng gợi ý:** 7–9 phút. **Phạm vi báo cáo:** giao diện và logic ứng dụng hiện có. Phần AI xử lý PDF, chunking, embedding, retrieval và sinh câu trả lời chưa được báo cáo là kết quả đã hoàn thành.

## Chuẩn bị

- Chạy frontend, API và PostgreSQL theo `docs/runbook.md`; kiểm tra đăng nhập được bằng tài khoản admin.
- Chuẩn bị hai tài khoản thuộc hai tổ chức khác nhau nếu muốn minh họa dữ liệu tách biệt, và một tài khoản member nếu muốn so sánh quyền.
- Kiểm tra trước đúng những thao tác sẽ làm trực tiếp. Với chức năng còn phụ thuộc pipeline AI, chỉ trình bày giao diện và luồng dự kiến, không hứa sẽ có câu trả lời AI trong buổi demo.

## 1. Giới thiệu bài toán — 45 giây

**Thao tác:** Mở trang chủ.

**Lời nói:**

> “Thưa thầy, Docite hướng tới một hệ thống hỏi đáp trên tài liệu nội bộ cho nhiều tổ chức. Ở giai đoạn hiện tại, em tập trung hoàn thiện **phần ứng dụng**: giao diện, tài khoản, không gian tổ chức, phân quyền, quản lý thành viên và tài liệu, cùng giao diện hội thoại. Phần xử lý AI trên nội dung PDF là giai đoạn tiếp theo.”

## 2. Đăng ký, đăng nhập và không gian tổ chức — 1,5 phút

**Thao tác:** Đăng nhập bằng tài khoản admin. Chỉ tên tổ chức ở thanh trên và các mục trong sidebar. Nếu có thời gian, cho xem ba lựa chọn ở màn hình xác thực: đăng nhập, tạo tổ chức, tham gia bằng mã mời.

**Lời nói:**

> “Một người dùng có thể tạo tổ chức mới; tài khoản đầu tiên trở thành admin. Người khác tham gia bằng mã mời do admin cấp. Sau khi đăng nhập, ứng dụng đưa người dùng vào không gian của tổ chức mình. Giao diện và API dùng cùng thông tin phiên để xác định tài khoản, vai trò và tổ chức; người dùng không tự nhập mã tổ chức để truy cập dữ liệu.”

> “Em cũng đã làm luồng khôi phục phiên đăng nhập, đăng xuất và quên mật khẩu bằng mã OTP. Các bước này phục vụ việc dùng ứng dụng như một sản phẩm thực tế, không chỉ là các màn hình tĩnh.”

## 3. Quản lý thành viên và phân quyền — 1,5 phút

**Thao tác:** Mở **Thành viên & mã mời**. Chỉ tab mã mời, tab thành viên, chọn vai trò member/admin khi tạo mã, các thao tác đổi vai trò và vô hiệu hóa tài khoản. Nếu có tài khoản member, mở trong cửa sổ khác để đối chiếu menu.

**Lời nói:**

> “Admin có thể tạo mã mời cho member hoặc admin, xem trạng thái mã và thu hồi mã. Mã member hiện có thể dùng nhiều lần trong thời hạn; mã admin dùng một lần. Khi người được mời đăng ký, vai trò được xác định từ mã mời ở máy chủ. Trong danh sách thành viên, admin có thể đổi vai trò, vô hiệu hóa hoặc kích hoạt lại tài khoản.”

> “Phân quyền được kiểm tra ở API. Ví dụ, member không có quyền quản lý lời mời hoặc tải lên và xóa tài liệu, kể cả khi cố gọi API trực tiếp.”

## 4. Kho tài liệu — 1,5 phút

**Thao tác:** Mở **Kho tài liệu**. Chỉ danh sách, tìm kiếm/lọc, trạng thái và thông tin hạn mức. Nếu đã kiểm tra upload trên máy demo, có thể tải một PDF nhỏ để cho thấy thao tác nhận tệp; không dùng trạng thái Ready để tuyên bố pipeline AI đã hoàn thành.

**Lời nói:**

> “Em đã làm phần quản lý tài liệu của ứng dụng. Admin có thể gửi PDF lên, xem danh sách, trạng thái và hạn mức, rồi xóa khi không cần. Ứng dụng kiểm tra tệp PDF, kích thước, quota và nội dung trùng. Member xem được danh sách tài liệu của tổ chức nhưng không có quyền upload hoặc xóa.”

> “Ở giai đoạn này, em trình bày **luồng quản lý tệp và metadata**. Phần đọc nội dung PDF để chia chunk, tạo embedding và phục vụ hỏi đáp vẫn là phần em sẽ làm tiếp; em chưa dùng màn hình này làm bằng chứng rằng AI đã hoàn chỉnh.”

## 5. Giao diện chat và lịch sử hội thoại — 1 phút

**Thao tác:** Mở **Chat có trích dẫn**. Chỉ ô nhập câu hỏi, khu vực hiển thị tin nhắn, danh sách hội thoại, thao tác tạo mới/đổi tên/xóa. Chỉ demo gửi câu hỏi nếu đã thử được toàn bộ luồng trên môi trường này trước giờ báo cáo.

**Lời nói:**

> “Em đã chuẩn bị giao diện hỏi đáp và phần quản lý hội thoại: tạo cuộc trò chuyện, xem lại lịch sử, đổi tên và xóa. API giới hạn hội thoại theo người tạo, nên admin không tự động xem được cuộc trò chuyện riêng của thành viên khác. Giao diện đã có chỗ hiển thị câu trả lời và nguồn trích dẫn, nhưng em chưa trình bày chất lượng trả lời AI ở thời điểm này.”

## 6. Tách dữ liệu giữa các tổ chức — 1 phút

**Thao tác:** Nếu đã chuẩn bị, đăng nhập tổ chức A và B ở hai cửa sổ, mở danh sách tài liệu/thành viên của mỗi bên để so sánh.

**Lời nói:**

> “Hai tổ chức dùng chung ứng dụng nhưng dữ liệu ứng dụng được tách theo mã tổ chức. Máy chủ lấy mã này từ phiên đăng nhập đã xác thực rồi dùng để lọc tài liệu, thành viên và hội thoại. Do đó khi đăng nhập tổ chức B, em không nhìn thấy danh sách của A. Ở bước AI sau này, em cũng sẽ phải giữ đúng ranh giới này trong toàn bộ quá trình truy xuất dữ liệu.”

**Nếu thầy hỏi riêng về RAG:** “Trong repository đã có hướng triển khai bộ lọc theo tổ chức ở kho vector, nhưng em chưa hoàn thành và kiểm chứng toàn bộ pipeline AI. Vì vậy em chưa khẳng định phần RAG đã được chứng minh bằng demo hôm nay.”

## 7. Cài đặt tài khoản và kết luận — 1 phút

**Thao tác:** Mở **Cài đặt tài khoản** và chỉ đổi tên hiển thị, đổi mật khẩu có xác nhận OTP; không cần đổi mật khẩu thật lúc trình bày.

**Lời nói:**

> “Ngoài các luồng chính, em đã làm trang quản lý tài khoản và các bước xác nhận khi đổi mật khẩu. Tóm lại, phần em hoàn thành hiện tại là nền ứng dụng để một tổ chức có thể tạo tài khoản, mời thành viên, phân quyền, quản lý tài liệu và sử dụng giao diện hội thoại. Giai đoạn tiếp theo em sẽ tập trung vào pipeline AI: trích xuất văn bản PDF, chunking, embedding, tìm kiếm theo tổ chức, tạo câu trả lời có trích dẫn và đánh giá chất lượng.”

## Nếu thầy hỏi “trong repository đã có code AI, sao em nói chưa làm?”

> “Repository đã có một số mã thử nghiệm và cấu trúc cho pipeline AI. Tuy nhiên em chưa hoàn thiện, kiểm thử và đánh giá nó như một chức năng có thể báo cáo kết quả. Vì vậy em tách rõ phần **đã hoàn thành để demo** là ứng dụng, còn phần AI là công việc đang phát triển.”

## Điều cần tránh khi trình bày

- Không nói đã hoàn thiện chunking, embedding, RAG hoặc trả lời có dẫn nguồn nếu chưa tự kiểm chứng được luồng đó.
- Không dùng một màn hình có nhãn “RAG có dẫn nguồn” làm bằng chứng rằng phần AI đã hoàn thành.
- Nếu một tác vụ xử lý PDF hiện `Processing` hoặc `Failed`, mô tả đúng trạng thái quan sát được; không giải thích thay cho kết quả chưa có.

