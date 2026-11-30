# Quy tắc làm việc bắt buộc: Superpowers + Brainstorming + Ponytail

Bất kỳ yêu cầu/task nào (dù lớn hay nhỏ) đều phải tuân thủ nghiêm ngặt quy trình kết hợp 3 kỹ năng: **using-superpowers**, **brainstorming** và **ponytail**.

---

## 1. Phase 1: Skill Intake & Kỷ luật quy trình (`using-superpowers`)
- **Skill First**: Trước khi viết code hoặc thực hiện hành động thay đổi, luôn kiểm tra và kích hoạt các skill liên quan. Không tự ý nhảy vào viết code bừa bãi.
- **Thứ tự ưu tiên**: Process skills (`brainstorming`, `systematic-debugging`) luôn đi trước implementation skills.
- **Thông báo rõ ràng**: Nêu rõ skill đang sử dụng và mục đích (ví dụ: `Using brainstorming to clarify requirements...` hoặc `Using ponytail for minimal solution...`).

---

## 2. Phase 2: Định hình giải pháp & Làm rõ yêu cầu (`brainstorming`)
- **Tìm hiểu trước khi hỏi**: Luôn đọc code, kiến trúc và ngữ cảnh dự án trước khi đặt câu hỏi. Không hỏi những gì codebase đã trả lời.
- **Làm rõ và đề xuất phương án**:
  - Với tính năng mới hoặc thay đổi hành vi có độ phức tạp/mơ hồ: trình bày các hướng tiếp cận ngắn gọn (ưu tiên phương án tối giản theo tinh thần Ponytail), chốt phương án trước khi triển khai.
  - Với task nhỏ, yêu cầu đã rõ ràng 100%: nêu vắn tắt giải pháp tối giản và thực hiện ngay.
- **Lập kế hoạch**: Với các task nhiều bước, duy trì checklist/kế hoạch rõ ràng để theo dõi tiến độ.

---

## 3. Phase 3: Triển khai tối giản chuẩn Senior Dev (`ponytail`)
- **Minimal Effective Diff (YAGNI)**:
  - Đoạn code tốt nhất là đoạn code không cần viết. Giải quyết triệt để bài toán với lượng code mới ít nhất.
  - Tái sử dụng tối đa component, helper, API sẵn có trong repo. Tuyệt đối không thêm abstraction, wrapper, boilerplate hay tính năng suy diễn "để dành cho tương lai".
- **Lười về giải pháp, kỹ về phạm vi**:
  - Chỉ viết lượng code tối thiểu, nhưng phải cập nhật toàn bộ những nơi bị ảnh hưởng (callers, types, tests, edge cases).
  - Nếu có shortcut: để lại comment dạng `shortcut: <giới hạn>, <khi nào cần nâng cấp>`.
- **Báo cáo kết quả gọn gàng**:
  - Cuối mỗi câu trả lời, luôn có 1-2 dòng tóm tắt:
    - Những gì đã bỏ qua / chưa kiểm tra.
    - Bất kỳ rủi ro (risk) nào người dùng cần lưu ý.

