# Báo cáo: tự rà soát bảo mật

Cập nhật: 2026-12-29. Bản đã thử: `c5a7d22`, có code ứng dụng giống `main` ở `6cbf820`. Chạy trên máy cá nhân, với
database và thư mục tạm. Không gọi Groq.

Plan: `docs/superpowers/plans/2026-12-28-11-attack-review.md`.

## Kết luận

- **Cả 15 phép thử đều bị chặn đúng.** Không phép thử nào đọc hay sửa được dữ liệu của tổ chức hoặc người dùng khác.
- **Trong lúc rà soát tìm ra một lỗi thật, đã sửa:** API tra email bằng `ilike`, nên `_` và `%` bị hiểu là ký tự đại
  diện và có thể khớp nhầm tài khoản khác. Giờ so khớp chính xác, có 4 test
  ([#29](https://github.com/haianh020505/Docite/pull/29)).
- **Chưa đủ để đưa lên mạng công khai.** Còn thiếu giới hạn số lần thử, xem phần rủi ro.

## Kết quả

| Kiểu thử | Kết quả | Test tự động trong CI |
|---|---|---|
| Đổi tổ chức trong token; token không có chữ ký | 401, 401 | `test_token_with_another_tenant_is_rejected` (mới) |
| Đoán ID tài liệu của tổ chức khác: xem, đọc nội dung, tải tệp, đổi loại, xóa | 404 cả 5 | `test_cross_tenant_documents_and_members`, `test_other_tenant_gets_404`, `test_patch_other_tenant_document_is_404` |
| Đọc cuộc trò chuyện của người khác, với vai trò admin cùng tổ chức và tổ chức khác | 404, 404 | `test_chat_is_private_to_its_owner_even_for_admins` |
| Dùng lại refresh token cũ | 401, token mới cũng bị thu hồi | `test_register_login_me_and_refresh_rotation` |
| Dùng lại mã mời admin; dùng mã đã thu hồi | 400, 400 | `test_concurrent_claims`, `test_inactive_codes_cannot_join_or_reveal` |
| Tên tệp có `../` và `..\` | Tệp nằm đúng thư mục của tổ chức | `test_hostile_filename_stays_in_the_tenant_folder` |
| Tệp 100 MB | 413 | `test_oversized_file_is_refused_without_reading_it` |

Chạy lại bằng `docs/superpowers/specs/2026-12-28-remaining-prototypes/attack_review.py`. Toàn bộ 145 test API đạt.

## Kiểm chứng các phép thử

- Test token giả hỏng khi tắt kiểm tra chữ ký.
- Bản đầu của script kiểm tra tên tệp luôn báo đạt: nó gửi PDF hỏng, API xóa tệp đó, nên tìm lúc nào cũng không thấy.
  Script giờ gửi PDF đọc được và so đường dẫn thật. Khi cố ý dùng tên tệp làm đường dẫn, script báo lỗi ở cả hai tên.

## Rủi ro còn lại

Các mục này lấy từ đọc code và tài liệu, chưa thử:

| Rủi ro | Mức độ | Cần làm |
|---|---|---|
| Không giới hạn số lần đăng nhập và số lần xin mã đặt lại mật khẩu. Mỗi mã chỉ cho thử 5 lần và cách nhau 60 giây, nhưng xin được nhiều mã | Cao nếu đưa lên mạng, thấp khi chạy ở máy | Giới hạn theo địa chỉ và theo tài khoản, trước khi deploy |
| `APP_ENV` mặc định là development, khi đó mã đặt lại mật khẩu cố định | Cao nếu quên đặt khi deploy | Đặt `APP_ENV=production`, ghi vào checklist phát hành |
| Đăng ký báo "Email đã được sử dụng", nên biết được một email có tài khoản hay không | Thấp | Chấp nhận, đổi lại người dùng hiểu lỗi |
| Máy chủ nhận hết tệp lớn vào ổ đĩa tạm trước khi từ chối, kể cả từ người chưa đăng nhập | Trung bình nếu đưa lên mạng | Giới hạn ở web server phía trước |
| Nội dung trong PDF có thể tìm cách điều khiển câu trả lời của mô hình | Thấp: chỉ ảnh hưởng tổ chức đã tải tệp đó lên | Chưa thử. Người dùng mở nguồn để kiểm tra |

## Quyết định tiếp theo

- Đưa bảng rủi ro vào tài liệu phát hành (plan 16).
- Chạy lại script trên bản phát hành thử, nếu code trong `apps/api/app/` thay đổi.
