# Role-Based Document Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ẩn khu vực thành viên/mã mời khỏi member và biến Kho tài liệu thành giao diện chỉ đọc tối giản cho member.

**Architecture:** Dùng role đã có trong session tại `AppShell` để lọc navigation và redirect member khỏi `/app/members`. Giữ route/page hiện tại, dùng role trong `DocumentsPage` để render hai mức thông tin: admin giữ đầy đủ chức năng, member chỉ thấy tên, trạng thái, tìm kiếm và lọc.

**Tech Stack:** React 19, TypeScript, React Router, Vite, Tailwind CSS 4, Vitest/kiểm tra frontend hiện có.

**Spec:** `docs/superpowers/specs/2026-11-01-role-based-document-library-design.md`

## Global Constraints

- Không thay đổi API, database, backend authorization hoặc dữ liệu tài liệu.
- Role phải lấy từ session xác thực; không dùng input của client để xác định tenant hoặc quyền.
- Admin giữ nguyên upload, xóa, quota và thông tin vận hành.
- Member vẫn thấy tài liệu `ready`, `processing`, `failed` nhưng không thấy quota, dung lượng, ngày tải lên, upload hoặc xóa.
- Không thêm dependency hoặc abstraction guard mới nếu logic có thể đặt trong `AppShell` hiện tại.
- Giữ chuỗi giao diện tiếng Việt và responsive layout hiện có.

## Review Focus

- Member tải trực tiếp `/app/members`: phải được chuyển về `/app/chat`, không gọi hoặc hiển thị trang quản trị.
- Member ở desktop và mobile: mục “Thành viên & mã mời” phải biến mất khỏi cả hai navigation.
- Member ở `/app/documents`: không được thấy quota/upload/dung lượng/ngày/nút xóa nhưng vẫn thấy tên và trạng thái.
- Admin ở `/app/documents`: không bị mất bất kỳ chức năng quản trị hiện tại nào.
- Dữ liệu trạng thái API dùng lowercase (`ready`, `processing`, `failed`): bộ lọc phải khớp dữ liệu thật và vẫn hiển thị đúng nhãn tiếng Việt.

---

### Task 1: Role-aware workspace navigation and route guard

**Files:**
- Modify: `apps/web/src/components/AppShell.tsx`
- Test: frontend test location if an existing test setup covers React components; otherwise verify with TypeScript/build and browser smoke check.

**Interfaces:**
- Consumes: `Session.role` from `getSession()` / `restoreSession()`.
- Produces: navigation rendered from role-aware `NAV_ITEMS`; member navigation excludes `/app/members`; member on `/app/members` is redirected to `/app/chat`.

- [ ] **Step 1: Add the failing behavioral check**

  Pin the expected behavior in the existing frontend test convention if one exists: an admin receives Chat, Kho tài liệu, and Thành viên & mã mời; a member receives only Chat and Kho tài liệu, and a member at `/app/members` navigates to `/app/chat`. If no component-test setup exists, record the browser smoke cases for the final verification instead of adding a new test framework.

- [ ] **Step 2: Implement the smallest role-aware change**

  In `AppShell`, derive the visible navigation from `session.role`, pass the filtered list to both desktop and mobile navigation, and add a `useEffect` redirect for a member whose pathname is `/app/members`. Keep `PAGE_TITLES` unchanged for valid routes and avoid changing backend calls.

- [ ] **Step 3: Verify navigation behavior**

  Run the available frontend checks from `apps/web/`:
  `npx tsc --noEmit -p tsconfig.app.json`
  and, if the project has component tests, the focused navigation test. Expected: no TypeScript errors and the role cases pass.

---

### Task 2: Minimal read-only document view for members

**Files:**
- Modify: `apps/web/src/pages/DocumentsPage.tsx`
- Test: existing frontend page/component test location if present; otherwise final browser smoke check plus TypeScript/build.

**Interfaces:**
- Consumes: existing `backendDocuments()` response and `Session.role`.
- Produces: admin view unchanged; member view contains only document name, status, search, and status filter.

- [ ] **Step 1: Add the failing behavioral check**

  Pin the member/admin rendering contract in the existing test convention if available: member output contains document names and translated statuses, does not contain quota/upload/delete/size/date controls; admin output still contains quota and upload/delete controls. Also cover filter values `ready`, `processing`, and `failed`.

- [ ] **Step 2: Implement member-specific rendering**

  In `DocumentsPage`, conditionally render the quota panel, member warning, admin upload panel, and per-document size/date/delete controls only for admin. Keep the shared document table/card, search, and filter for both roles. Update filter option values to match the API status values while preserving Vietnamese labels. Remove the member warning because the reduced UI communicates the permission boundary directly.

- [ ] **Step 3: Verify the page behavior**

  Run:
  `npx tsc --noEmit -p tsconfig.app.json`
  `npm run lint`
  `npm run build`
  Expected: all commands pass; build completes with the existing Vite output.

---

### Task 3: End-to-end frontend verification

**Files:**
- Modify: none unless verification exposes an issue.

- [ ] **Step 1: Run the complete frontend checks**

  From `apps/web/`, run `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, and `npm run build`.

- [ ] **Step 2: Perform desktop browser smoke checks**

  Verify with an admin session: all three navigation items remain visible; document quota, upload, size/date and delete remain available. Verify with a member session: only Chat and Kho tài liệu are visible; member documents show names/status/search/filter only; direct `/app/members` lands on `/app/chat`.

- [ ] **Step 3: Confirm backend boundary remains intact**

  Do not loosen or remove API authorization. If the member UI makes no members/invites request after redirect, record that as the expected result; backend tests remain unchanged.

- [ ] **Step 4: Report actual results and unresolved risks**

  Include command output status, browser verification status, and any skipped test setup or environment limitation. Do not claim mobile Playwright verification is required; desktop/browser verification is sufficient for this task per project memory.
