# Thành viên & mã mời theo tab — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tách trang quản trị thành viên và mã mời thành hai tab dễ quét hơn, đồng thời bổ sung thông tin vòng đời mã mời, tìm kiếm/lọc thành viên và thao tác quản trị thành viên.

**Architecture:** Giữ route `/app/members`, API hiện tại và một `MembersPage`; thêm state/rendering theo tab trong frontend. Dữ liệu đã tải được lọc ở client, không thêm migration hay endpoint phân trang trong lần này.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS 4, lucide-react, FastAPI hiện có.

**Spec:** [2026-11-01-members-invites-tabs-design.md](../specs/2026-11-01-members-invites-tabs-design.md)

## Global Constraints

- Giữ một mục sidebar và route hiện tại `/app/members`.
- Hai tab là `Mã mời` và `Thành viên (số lượng)`.
- Không thêm search/filter/pagination server-side trong lần này.
- Không thêm migration lưu người sử dụng invite nếu backend hiện tại chưa expose dữ liệu đó.
- Không hiển thị plaintext mã mời sau lần tạo lại; chỉ mã vừa tạo mới có thể sao chép.
- Tenant identity và quyền admin tiếp tục do backend xác thực.
- Giữ user-visible strings theo convention tiếng Việt.
- Không dùng màu sắc làm chỉ báo trạng thái duy nhất; mọi trạng thái phải có text.
- Không commit hoặc push nếu chưa được yêu cầu.

## Review Focus

- Chuyển tab khi dữ liệu đang tải hoặc API lỗi phải giữ lỗi/loading hợp lệ và không làm mất dữ liệu đã có; kiểm tra trong task 1.
- Tìm kiếm không phân biệt hoa thường và phải xử lý email có khoảng trắng đầu/cuối; kiểm tra trong task 2.
- Bộ lọc vai trò/trạng thái phải hoạt động độc lập và kết hợp được; kiểm tra trong task 2.
- Mã mời vừa tạo phải sao chép được, còn mã lịch sử không được giả vờ có plaintext; kiểm tra trong task 3.
- Thành viên cuối cùng không được vô tình mất quyền admin cuối cùng; UI phải dùng endpoint hiện có và dialog xác nhận; kiểm tra trong task 4 và test API hiện có.

---

### Task 1: Refactor page state và khung hai tab

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx`
- Modify: `apps/web/src/components/AppShell.tsx` only if the shorter title needs the route label updated
- Test: manual browser verification; no frontend test harness currently identified

**Interfaces:**
- Consumes: existing `backendInvites(): Promise<Invite[]>`, `backendMembers(): Promise<Member[]>`, `getSession()`, and `Session`/`Invite`/`Member` types.
- Produces: `MembersPage` with local tab state (`"invites" | "members"`), stable loading/error behavior, and two accessible tab panels.

- [ ] **Step 1: Add the tab state and accessible tab controls**
  - Default to `invites`.
  - Render buttons with `role="tab"`, `aria-selected`, and `aria-controls`.
  - Render only the active panel while preserving the loaded `invites` and `members` state.
  - Use labels `Mã mời` and `Thành viên ({members.length})`.

- [ ] **Step 2: Update page copy and spacing**
  - Change the heading to `Thành viên & mã mời`.
  - Keep the existing privacy/security description.
  - Reduce only the header-to-content spacing by approximately 15–20%; do not rewrite global layout tokens.
  - Keep the existing admin/non-admin notice behavior.

- [ ] **Step 3: Render the invite generator only in the `invites` tab**
  - Keep role selection, create action, copy-failure notice, and revoke confirmation behavior unchanged.
  - Ensure the generator remains the first visual action in the invite tab.

- [ ] **Step 4: Render the member section only in the `members` tab**
  - Move the existing member section into the member tab panel without changing its data source yet.
  - Keep mobile and desktop layout paths available for the next task.

- [ ] **Step 5: Verify the shell manually**
  - Run `npm run lint` from `apps/web/`.
  - Run `npx tsc --noEmit -p tsconfig.app.json` from `apps/web/`.
  - Expected: no lint or TypeScript errors; switching tabs changes visible content without a new request.

### Task 2: Add client-side member search, filters, and responsive data presentation

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx`
- Modify: `apps/web/src/lib/types.ts` only if existing `Member`/`Role` types lack required fields
- Test: manual browser verification of combined filters and empty state

**Interfaces:**
- Consumes: `members: Member[]` from Task 1.
- Produces: derived `visibleMembers` filtered by `memberQuery`, `memberRoleFilter`, and `memberStatusFilter`; controls labeled in Vietnamese.

- [ ] **Step 1: Add filter state and derived filtering**
  - Add a search input for email/name, role filter (`Tất cả`, `Admin`, `Member`), and status filter (`Tất cả`, `Đang hoạt động`, `Đã vô hiệu hóa`).
  - Trim the query and compare with `toLocaleLowerCase("vi-VN")` so matching is case-insensitive.
  - Apply all active filters together to the loaded list.

- [ ] **Step 2: Add the member toolbar**
  - Show the filtered result count and a clear-filters action only when a filter is active.
  - Give the search input a visible label and accessible name.
  - Keep controls at least touch-friendly and allow wrapping on narrow widths.

- [ ] **Step 3: Replace the member grid with a responsive table/card presentation**
  - Desktop columns: `Thành viên`, `Vai trò`, `Trạng thái`, `Ngày tham gia`, `Thao tác`.
  - Mobile: retain a stacked card layout with the same information and actions.
  - Display inactive members distinctly with text, not color alone.
  - Use `created_at` only if available from the current API response; otherwise omit the date column rather than inventing data.

- [ ] **Step 4: Add filtered empty states**
  - When the organization has no members, retain the existing empty state.
  - When members exist but filters match none, show `Không tìm thấy thành viên phù hợp` and a clear-filters action.

- [ ] **Step 5: Verify the filters manually**
  - Check uppercase/lowercase email search, leading/trailing spaces, role-only filtering, status-only filtering, combined filtering, reset, and no-result behavior.
  - Run `npm run lint` and `npx tsc --noEmit -p tsconfig.app.json`.
  - Expected: all checks pass and no horizontal overflow is introduced at the supported mobile width.

### Task 3: Improve invite history, summaries, and one-time creation feedback

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx`
- Modify: `apps/web/src/lib/backendApi.ts` only if existing response mapping omits fields already returned by API
- Modify: `apps/web/src/lib/types.ts` only if existing invite types omit fields already available
- Test: manual browser verification of invite states and copy behavior

**Interfaces:**
- Consumes: `Invite[]` and `backendCreateInvite()` from the existing API client.
- Produces: invite summary labels, lifecycle columns, one-time created-code feedback, and safe historical-code rendering.

- [ ] **Step 1: Replace the ambiguous invite count**
  - Show explicit counts such as `1 đang hoạt động · 1 đã dùng · 1 hết hạn`.
  - Omit zero-count segments to avoid noise; if there are no invites, show `Chưa có mã mời`.

- [ ] **Step 2: Add lifecycle data to invite rows**
  - Show role, status text, created date, expiry date, and available action.
  - Use the existing `expiresAt` mapping and add `createdAt` to the frontend mapping only if the current API response exposes `created_at`.
  - Keep statuses `Đang hoạt động`, `Đã dùng`, `Đã hết hạn`, and `Đã thu hồi` explicit in text.
  - Do not invent `used_by`; the current API/model response does not expose the consuming user.

- [ ] **Step 3: Make historical code privacy clear**
  - Replace the raw `(chỉ hiển thị khi tạo)` table value with a neutral masked/hidden presentation and helper text explaining that plaintext is unavailable after creation.
  - Keep copy action available only for the code returned by the create response during the current session.

- [ ] **Step 4: Add a clear created-code result area**
  - After successful creation, show the returned code prominently with `Sao chép mã` and a dismiss action or clear replacement when another code is created.
  - Preserve the existing automatic clipboard copy and manual-copy fallback.
  - Do not persist the plaintext code to local storage or reload it from the history endpoint.

- [ ] **Step 5: Improve visual hierarchy**
  - Give the invite generator a lightly tinted action surface.
  - Keep history as a white data surface with clearer borders and restrained shadow.
  - Keep the implementation local to existing classes/tokens; do not add a new component library.

- [ ] **Step 6: Verify invite behavior manually**
  - Check empty history, successful creation, automatic copy, failed clipboard fallback, active revoke, used/expired/revoked labels, and tab switching.
  - Run `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, and `npm run build`.
  - Expected: plaintext appears only in the immediate creation result and is not reconstructed after reload.

### Task 4: Expose existing member administration actions safely

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx`
- Modify: `apps/web/src/lib/backendApi.ts`
- Modify: `apps/web/src/lib/auth.ts` or shared error handling only if needed to surface API errors consistently
- Test: existing API security tests plus manual admin/member interaction verification

**Interfaces:**
- Consumes: existing backend endpoints `PATCH /v1/members/{member_id}/role`, `DELETE /v1/members/{member_id}`, and `POST /v1/members/{member_id}/reactivate`.
- Produces: `backendChangeMemberRole(id: string, role: Role): Promise<Member>`, `backendDeactivateMember(id: string): Promise<void>`, and `backendReactivateMember(id: string): Promise<Member>`; accessible per-member overflow actions.

- [ ] **Step 1: Add typed API client functions**
  - Implement the three functions in `apps/web/src/lib/backendApi.ts` using existing `apiRequest` conventions.
  - Map returned member payloads through the existing member mapper.
  - Keep backend error messages available to `apiErrorMessage`.

- [ ] **Step 2: Add an accessible overflow menu/action surface**
  - Add a labeled button for each member, with a visible focus state and `aria-expanded` while open.
  - Available actions: change role; deactivate active member; reactivate inactive member.
  - Do not show destructive deactivation without a confirmation dialog.

- [ ] **Step 3: Add role-change and deactivation confirmations/feedback**
  - Confirm role changes when they alter permissions.
  - Confirm deactivation with the member email and explain that active sessions will be revoked.
  - Disable the action while the request is pending and show an error notice on failure.
  - Refresh or update the member list after success and close the menu/dialog.

- [ ] **Step 4: Preserve backend safety rules**
  - Do not add client-side bypasses for the last-admin rule; display the API conflict error clearly.
  - Do not expose member management controls to non-admin sessions.
  - Keep the member endpoint tenant-scoped through the existing authenticated API path.

- [ ] **Step 5: Verify member actions**
  - Run the relevant API tests: `pytest tests/security/ -v` and `pytest tests/integration/ -v` from `apps/api/` when the PostgreSQL test environment is available.
  - Run frontend lint, TypeScript check, and build from `apps/web/`.
  - Manually verify keyboard opening/closing, focus visibility, admin action success, API failure, last-admin conflict, and member-role restrictions.

### Task 5: Final verification and documentation evidence

**Files:**
- Modify: `docs/reports/` corresponding weekly/work-item report if this is being completed as a planned item
- No new product files unless verification exposes a defect

**Interfaces:**
- Consumes: completed Tasks 1–4.
- Produces: verified build evidence and updated project report with unresolved limits.

- [ ] **Step 1: Run frontend verification**
  - From `apps/web/`: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, and `npm run build`.
  - Record actual results; do not claim success for skipped commands.

- [ ] **Step 2: Run relevant backend verification**
  - From `apps/api/`: `ruff check .`, `ruff format --check .`, and the relevant member/auth/security tests.
  - Do not run destructive database operations against the normal development database.

- [ ] **Step 3: Perform desktop and responsive browser walkthrough**
  - Verify desktop layout, narrow mobile layout, tab switching, loading/error/empty states, filters, invite creation/copy/revoke, and member actions.
  - Confirm keyboard focus, labels, and no horizontal scrolling.

- [ ] **Step 4: Update the report**
  - Document objectives, implementation, verification evidence, and the known Phase A limit: all members/invites are still loaded before client-side filtering and there is no `used_by` field yet.

- [ ] **Step 5: Review the final diff**
  - Run `git diff --check` and inspect only files belonging to this feature.
  - Do not commit or push unless explicitly requested.
