# UI/UX Audit & Taste Review Report — Docite Platform

**Generated:** 2026-11-01  
**Project:** Docite — Enterprise RAG Knowledge Base  
**Evaluator:** `ui-ux-pro-max` + `taste-skill`  
**Stack:** React 19, Tailwind CSS v4, Lucide React, FastAPI  

---

## 1. Executive Summary

Docite sở hữu nền tảng thiết kế tốt với tone màu hiện đại (Cobalt `#1E3A8A`, Deep Navy `#1c1b35`, Teal citation `#0D9488`), thông điệp sản phẩm rõ ràng, và cấu trúc luồng người dùng chặt chẽ. Tuy nhiên, qua quá trình rà soát chi tiết bằng **10 danh mục ưu tiên của UI/UX Pro Max** kết hợp tiêu chuẩn thẩm mỹ cao (**Taste & Visual Polish**), phát hiện một số điểm cần tinh chỉnh để đạt chất lượng Enterprise SaaS cao cấp nhất.

| Mức độ ưu tiên | Danh mục | Số vấn đề | Trọng tâm |
|---|---|:---:|---|
| **P1** | **Accessibility (WCAG 2.2 AA)** | 4 | Tương phản nhãn nhỏ, aria-describedby cho lỗi form, focus trap |
| **P2** | **Touch & Interaction** | 3 | Touch target trên mobile (< 44px ở vài chip/filter), hit area |
| **P3** | **Performance & Layout Shift** | 2 | Aspect ratio trên các mock window & svg ribbon |
| **P4** | **Style Selection & Anti-AI Slop (Taste)** | 5 | Khử emoji icon, đồng bộ icon chevron, bỏ trùng lặp logo desktop |
| **P5** | **Layout & Responsive Polish** | 4 | Bảng dữ liệu trên mobile (< 640px), layout chat trên tablet |
| **P6** | **Typography & Color Tokens** | 4 | Loại bỏ raw hex rải rác, chuẩn hóa font size tối thiểu >= 12px |
| **P7** | **Animation & Motion** | 2 | Smooth accordion animation, micro-interaction state feedback |
| **P8** | **Forms & Feedback** | 4 | Toggle hiển thị mật khẩu, inline validation, autofocus OTP |
| **P9** | **Navigation & Breadcrumbs** | 2 | Context header trên AppShell desktop thay vì duplicate logo |
| **P10** | **Data Density & Tables** | 2 | Trạng thái rỗng, quota progress styling |

---

## 2. Chi tiết đánh giá theo từng khu vực giao diện

### Khu vực 1: Landing Page (`LandingPage.tsx` & components)

#### Điểm sáng (Strengths):
- Hero Showcase (`HeroSection.tsx`) có tính năng mô phỏng luồng RAG rất ấn tượng, có nút Pause/Resume tuân thủ WAI auto-rotation.
- Demo cách ly multi-tenant (`IsolationDemoSection.tsx`) trực quan, chứng minh giá trị cốt lõi chống rò rỉ dữ liệu chéo giữa các tổ chức.
- FAQ accordion (`FAQSection.tsx`) có đầy đủ `aria-expanded` và `aria-controls`.

#### Vấn đề phát hiện & Đề xuất cải thiện:
1. **[P4 - Style] Khử emoji trong Citation Chip:**
   - *Hiện trạng:* File `CitationChip.tsx` (dùng ở cả Hero, Steps, Value và Chat) đang dùng emoji văn bản: `<span>📄 {citation.docName}</span>` và ký tự unicode thô `<span>{isOpen ? "▲" : "▼"}</span>`.
   - *Đánh giá Taste:* Emoji hệ thống hiển thị khác nhau trên Windows/macOS/iOS/Android và làm giảm vẻ chuyên nghiệp.
   - *Khắc phục:* Thay `📄` bằng `<FileText size={13} className="text-teal-600" />` và `▲/▼` bằng `<ChevronDown className={cn("transition-transform", isOpen && "rotate-180")} size={12} />`.
2. **[P6 - Typography & Color] Rải rác mã màu hex cứng trong Tailwind:**
   - *Hiện trạng:* Trong `IsolationDemoSection.tsx` và `StepsSection.tsx` có nhiều lớp `text-[#16152a]`, `text-[#55526b]`, `text-[#9995a8]`, `text-[#666]`, `text-[11px]`.
   - *Khắc phục:* Đưa về các semantic tokens đã khai báo trong `index.css`: `var(--docite-ink)`, `var(--docite-ink-soft)`, `var(--docite-ink-muted)`, và nâng kích thước nhãn từ 11px lên 12px (text-xs) để đảm bảo độ đọc trên di động.
3. **[P9 - Dead Code Clean-up] Dọn dẹp code thừa trong `TemplateSections.tsx`:**
   - *Hiện trạng:* `TemplateSections.tsx` chứa các export `SolutionsSection`, `StepsSection`, `SecuritySection` không còn được `LandingPage.tsx` import sử dụng.
   - *Khắc phục:* Giữ file gọn gàng hoặc loại bỏ các component dead-code để tối ưu bundle size.

---

### Khu vực 2: Khối Xác thực & Đăng nhập (`AuthPage.tsx`)

#### Điểm sáng (Strengths):
- 3 tab rõ ràng (Đăng nhập, Tạo tổ chức, Nhập mã mời) phù hợp chính xác với mô hình B2B multi-tenant không công khai danh sách tổ chức.
- Luồng OTP 6 chữ số có hỗ trợ paste tự động, tự nhảy focus giữa các ô input, hỗ trợ đếm ngược resend cooldown.
- Thiết kế card nổi bật trên nền ambient gradient sang trọng.

#### Vấn đề phát hiện & Đề xuất cải thiện:
1. **[P8 - Forms] Thiếu nút ẩn/hiện mật khẩu (Password Visibility Toggle):**
   - *Hiện trạng:* Cả 3 tab Login, Register, Invite và form Đặt lại mật khẩu đều là `<input type="password">` thuần túy, người dùng không thể kiểm tra lỗi gõ sai mật khẩu (đặc biệt khi nhập mật khẩu dài >= 8 ký tự trên điện thoại).
   - *Khắc phục:* Bổ sung nút icon `<Eye size={16} />` / `<EyeOff size={16} />` ở đuôi ô input mật khẩu với `aria-label="Hiện/ẩn mật khẩu"`.
2. **[P8 - Forms] Liên kết lỗi với input bằng `aria-describedby`:**
   - *Hiện trạng:* Khi submit thiếu trường hoặc lỗi mật khẩu ngắn, thông báo lỗi hiển thị ở thẻ trên cùng hoặc `<small>` bên dưới nhưng input chưa có `aria-describedby` và `aria-invalid="true"`.
   - *Khắc phục:* Gắn `aria-invalid={invalidFields.includes("password")}` và `aria-describedby="password-error"`.
3. **[P1 - Accessibility] Hỗ trợ dán toàn bộ mã mời (Paste invite code):**
   - *Hiện trạng:* Trường `inviteCode` tự động viết hoa và font mono, nên bổ sung nút "Dán từ clipboard" tiện dụng nếu trình duyệt hỗ trợ.

---

### Khu vực 3: Giao diện Không gian làm việc (`AppShell.tsx`)

#### Điểm sáng (Strengths):
- Sau khi refactor vừa rồi, sidebar bên trái sạch sẽ, không còn thanh chân trang thừa thãi.
- Nút đăng xuất chuyển lên góc phải trên cùng (`docite-app__header-signout`) gọn gàng, hiệu ứng hover đỏ nhã nhặn.
- Thanh bottom nav cho mobile (< 768px) tự động hiển thị mượt mà.

#### Vấn đề phát hiện & Đề xuất cải thiện:
1. **[P4 / P9 - Taste & Layout] Trùng lặp logo trên Desktop Header:**
   - *Hiện trạng:* Trên màn hình Desktop (>= 768px), cột Sidebar bên trái đã có Logo Docite to rõ (`DociteLogo variant="full"`). Nhưng trên thanh Header của phần main content bên phải, lại hiển thị tiếp một icon Docite nhỏ (`<Brand compact theme="light" />`).
   - *Đánh giá Taste:* Trên desktop, hiển thị 2 logo Docite cùng lúc trong cùng tầm mắt tạo cảm giác thừa thãi.
   - *Khắc phục:*
     - Trên Mobile (< 768px): Giữ nguyên `<Brand compact />` ở Header trái vì sidebar bị ẩn.
     - Trên Desktop (>= 768px): Thay icon Docite bằng **Breadcrumb / Tiêu đề vị trí** (Ví dụ: `Không gian làm việc / Kho tài liệu` hoặc hiển thị tên tổ chức hiện tại kèm icon phân quyền). Điều này tăng tính định hướng công việc và tạo phong thái Enterprise Dashboard chuẩn mực.
2. **[P1 - Accessibility] Focus ring trên Header Signout button:**
   - Bổ sung `focus-visible:ring-2 focus-visible:ring-red-400` rõ ràng khi dùng phím `Tab` duyệt tới nút Đăng xuất.

---

### Khu vực 4: Trang Hỏi đáp Chat (`ChatPage.tsx` & components)

#### Điểm sáng (Strengths):
- Luồng hỏi đáp có gợi ý câu hỏi mẫu (`docite-chat__suggestions`) khi phiên trò chuyện mới chưa có tin nhắn.
- Hiển thị chip trích dẫn nguồn số trang chi tiết, có phân biệt trường hợp không tìm thấy nguồn (`docite-chat__no-source`).
- Tự động cuộn mượt xuống đáy khi có phản hồi mới.

#### Vấn đề phát hiện & Đề xuất cải thiện:
1. **[P5 - Responsive] Tỷ lệ chia cột trên màn hình Medium / Tablet:**
   - *Hiện trạng:* `lg:grid-cols-12` với `lg:col-span-3` (Lịch sử) và `lg:col-span-9` (Cửa sổ chat). Trên màn hình 1024px - 1280px, cột Lịch sử 3/12 (~250px) có thể hơi chật nếu tên câu hỏi dài.
   - *Khắc phục:* Đổi thành `lg:grid-cols-12` với `lg:col-span-4 xl:col-span-3` và `lg:col-span-8 xl:col-span-9` để cân đối nhịp độ thị giác.
2. **[P8 - Feedback] Trạng thái đang sinh câu trả lời (AI Thinking State):**
   - *Hiện trạng:* Đang hiển thị dot nhấp nháy tĩnh với text `"Đang tìm kiếm trong tài liệu PDF và tổng hợp trích dẫn…"`.
   - *Đề xuất Taste:* Bổ sung skeleton shimmer nhẹ cho bubble câu trả lời trong lúc chờ stream/query để tránh layout jump (CLS).
3. **[P2 - Interaction] Nút sao chép câu trả lời (Copy Message Action):**
   - *Hiện trạng:* Tin nhắn phản hồi của trợ lý chưa có nút Copy văn bản nhanh.
   - *Khắc phục:* Thêm nút icon `<Copy size={13} />` nhỏ mờ ở góc bubble tin nhắn của bot (hiện khi hover), bấm vào copy nội dung trả lời kèm nguồn.

---

### Khu vực 5: Trang Kho tài liệu (`DocumentsPage.tsx`)

#### Điểm sáng (Strengths):
- Thanh hạn mức (Storage Quota) trực quan kép: Đếm số lượng tệp (tối đa 20) và đo dung lượng MB (tối đa 200 MB) có thanh progress bar chuẩn ngữ nghĩa.
- Kéo thả file PDF hỗ trợ chặn ngay phía client nếu sai định dạng.
- Phân quyền Admin vs Member rõ rệt (Member thấy banner cảnh báo quyền xem, ẩn vùng upload, cột hành động ghi rõ "Chỉ xem").
- Hộp thoại xác nhận xóa (`ConfirmDialog`) an toàn, cảnh báo số MB sẽ giải phóng.

#### Vấn đề phát hiện & Đề xuất cải thiện:
1. **[P5 / P10 - Mobile Table] Bảng dữ liệu trên màn hình hẹp (< 640px):**
   - *Hiện trạng:* Bảng 5 cột (`docite-table`) bị tràn ngang trên điện thoại, buộc người dùng phải vuốt ngang cả trang.
   - *Khắc phục:* Trên mobile (< 640px), chuyển đổi dạng bảng sang **Card danh sách tài liệu** (mỗi card gồm: icon PDF + tên tệp, badge trạng thái, dung lượng + ngày tải, và nút xóa), trên desktop giữ nguyên dạng Table.
2. **[P1 - Accessibility] Focus mặc định của ConfirmDialog:**
   - *Hiện trạng:* Khi mở popup xóa tài liệu, nút xóa nguy hiểm không nên được auto-focus để tránh vô tình nhấn Enter. Nút "Hủy" nên nhận focus trước.

---

### Khu vực 6: Trang Quản trị Thành viên & Mã mời (`MembersPage.tsx`)

#### Điểm sáng (Strengths):
- Có cơ chế tạo mã một lần bảo mật: Cảnh báo rõ mã chỉ hiển thị lúc tạo và tự động sao chép ngay.
- Có cơ chế fallback xuất sắc: Khi clipboard API bị chặn bởi quyền hạn trình duyệt, tự động hiển thị ô input chọn mã thủ công (`copyFailedCode`).
- Danh sách thành viên hiển thị role badge Admin / Member rõ ràng.

#### Vấn đề phát hiện & Đề xuất cải thiện:
1. **[P5 / P10 - Table Layout] Bảng danh sách mã mời trên Mobile:**
   - *Khắc phục:* Tương tự trang tài liệu, thêm responsive card view trên mobile cho danh sách mã mời để tránh tràn ngang.
2. **[P8 - Feedback] Thông báo khi thu hồi mã thành công:**
   - *Hiện trạng:* Sau khi thu hồi mã thành công, chỉ làm mới danh sách mà chưa có toast/banner thông báo xác nhận thành công.
   - *Khắc phục:* Thêm banner notice xanh `"Đã thu hồi mã mời thành công."` trong 3 giây.

---

## 3. Bảng tổng hợp hành động cải tiến theo độ ưu tiên (Action Plan)

| Hạng mục | Tệp tác động | Công việc cụ thể | Tác động |
|---|---|---|:---:|
| **1. Khử Emoji & Nâng cấp CitationChip** | `CitationChip.tsx` | Thay `📄` và `▲/▼` bằng SVG Lucide `FileText`, `ChevronDown` có xoay 180° mượt mà. | **High Taste** |
| **2. Password Toggle cho Form Auth** | `AuthPage.tsx` | Bổ sung nút icon con mắt ẩn/hiện mật khẩu cho tất cả ô nhập password. | **High UX** |
| **3. Breadcrumb / Contextual Header** | `AppShell.tsx` | Desktop: hiển thị vị trí trang hiện tại thay vì lặp lại Logo Docite. Mobile: giữ logo compact. | **High Polish** |
| **4. Responsive Cards cho Bảng dữ liệu** | `DocumentsPage.tsx`, `MembersPage.tsx`, `index.css` | Trên màn hình mobile (< 640px), tự chuyển đổi bảng sang danh sách thẻ dễ đọc, không bị tràn ngang. | **High Mobile UX** |
| **5. Chuẩn hóa màu sắc & phông chữ** | `IsolationDemoSection.tsx`, `index.css` | Thay thế các mã màu hex thô và font-size 11px bằng semantic tokens. | **Design System** |
| **6. Sao chép tin nhắn trong Chat** | `MessageBubble.tsx` | Bổ sung nút Copy nhanh câu trả lời của trợ lý kèm hiệu ứng đã chép. | **High Utility** |

---
*Báo cáo được lưu trữ tại file: `.ui-audit/ui-audit-diagnosis.md`.*

