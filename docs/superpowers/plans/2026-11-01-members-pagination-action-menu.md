# Members Pagination & Icon Action Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add client-side pagination with a maximum of 10 rows per page to both member/invite lists and replace the member action popup contents with a compact icon-labeled dropdown while preserving existing actions, authorization, and responsive layouts.

**Architecture:** Keep `MembersPage` as the single owner of list, filter, pagination, and popup state. Filter members first, derive page counts and slices locally, and render the same slices in the existing desktop-table and mobile-card branches. Reuse the existing portal-based `MemberMenu`, changing only its action presentation and adding the missing accessible relationship; no backend or dependency changes are needed.

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 4, existing CSS tokens, `lucide-react`, browser walkthrough for interaction/layout verification.

**Spec:** `docs/superpowers/specs/2026-11-01-members-pagination-action-menu-design.md`

## Global Constraints

- Dùng constant frontend `PAGE_SIZE = 10`.
- Thành viên: lọc theo query/role/status trước, sau đó lấy slice của trang hiện tại.
- Invite history: lấy slice của danh sách invite theo trang hiện tại.
- Khi filter/search thay đổi, reset trang thành viên về 1.
- Khi reload hoặc thay đổi dữ liệu làm số trang hiện tại vượt quá tổng số trang, clamp về trang cuối hợp lệ.
- Hiển thị số kết quả hiện tại và tổng số kết quả; chỉ hiển thị thanh phân trang khi có nhiều hơn một trang.
- Nút Previous/Next có trạng thái disabled ở biên, accessible label tiếng Việt và focus state rõ ràng.
- Mobile vẫn dùng card cho member/invite; pagination dùng chung ở dưới danh sách và không tạo horizontal overflow.
- Không thêm server-side pagination hoặc query parameters mới ở backend.
- Không thêm dependency UI hoặc thư viện positioning.
- Không thay đổi dữ liệu invite, thêm `used_by`, migration hay endpoint mới.
- Không thay đổi quyền hạn thực tế của Admin/Member.
- User-visible strings dùng tiếng Việt theo convention hiện tại, ngoại trừ nhãn role `Admin`/`Member` đã có.
- Không expose tenant selector hoặc tenant data mới ở frontend.
- Không lưu plaintext invite code lịch sử.
- Giữ target touch đủ lớn và keyboard focus visible.
- Chỉ sửa frontend files liên quan, trừ khi verification chứng minh cần thay đổi khác.
- Do not commit or push unless explicitly requested.

## Review Focus

- A filtered member result set must paginate the filtered rows, not the unfiltered source, and changing any filter/search must return to page 1.
  - Browser test in Task 1: navigate to a later member page, change search/filter, assert page 1 and the first filtered result are shown.
- Refreshing, creating, or revoking data must not leave the UI on an empty page beyond the new last page.
  - Browser test in Task 1: reduce a multi-page list while on its last page and assert the page clamps to the last valid page.
- Exactly 10 rows must be the maximum on both desktop and mobile, while two-row and exactly-ten-row lists must not show unnecessary pagination controls.
  - Browser test in Task 2: verify 2, 10, and 11+ item fixtures in both responsive render paths.
- Pagination controls must remain operable and readable on narrow screens without page-level horizontal overflow.
  - Browser test in Task 2: inspect a mobile viewport, click Previous/Next, and assert `document.documentElement.scrollWidth <= window.innerWidth`.
- The portalled action menu must preserve the existing role/deactivation/reactivation semantics, remain inside the viewport, and expose text labels in addition to icons.
  - Browser test in Task 3: open an edge-row menu, assert its bounds, verify all four labels/icons and disabled current-role action, then exercise Escape/focus restoration.

---

### Task 1: Add pagination state and derived member/invite slices

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx:1-199` for `PAGE_SIZE`, page state, derived counts/slices, reset/clamp behavior, and mutation refresh behavior
- Test: desktop/browser walkthrough using the running app; no frontend automated test harness is currently configured

**Interfaces:**
- Consumes: existing `members`, `invites`, `visibleMembers`, `refresh`, `handleCreateInvite`, `confirmRevokeInvite`, and member filter state.
- Produces: `paginatedMembers`, `paginatedInvites`, `memberPageCount`, `invitePageCount`, `memberPage`, and `invitePage` values used by rendering and pagination controls in Tasks 2–3.

- [ ] **Step 1: Establish the intended derived-state cases before editing production code**
  - Record the browser assertions for lists of 2, exactly 10, and 11+ items: the displayed slice must never exceed 10; one-page lists must have no pagination bar; multi-page lists must expose a valid current page.
  - Record the filter-reset case: on a later member page, changing query, role, or status must show page 1.
  - Record the clamp case: after data shrinks, the current page must not exceed the recalculated last page.
  - Expected baseline: the current page has no pagination state or controls, so these assertions cannot yet be performed.

- [ ] **Step 2: Add `const PAGE_SIZE = 10` and page state in `MembersPage`**
  - Add `memberPage` and `invitePage`, both initially `1`, alongside the existing list/filter state.
  - Keep all pagination frontend-only; do not alter API calls or response types.

- [ ] **Step 3: Derive counts and slices from the existing data**
  - Keep `visibleMembers` as the filtered source.
  - Derive `memberPageCount = Math.max(1, Math.ceil(visibleMembers.length / PAGE_SIZE))` and `invitePageCount = Math.max(1, Math.ceil(invites.length / PAGE_SIZE))`.
  - Derive `paginatedMembers` and `paginatedInvites` using `(page - 1) * PAGE_SIZE` and `.slice(...)`.
  - The displayed count text must continue to distinguish filtered results from total members and must not claim that the current page is the full result set.

- [ ] **Step 4: Reset and clamp page state at the existing state boundaries**
  - Reset `memberPage` to `1` when `memberQuery`, `memberRoleFilter`, or `memberStatusFilter` changes; `clearMemberFilters` must also leave the page at `1`.
  - Clamp `memberPage` against `memberPageCount` and `invitePage` against `invitePageCount` when filtered/data lengths change, including refresh, invite creation, and invite revocation.
  - Avoid an effect loop by only setting state when the current page is greater than the computed page count.
  - Preserve current refresh/error/API behavior.

- [ ] **Step 5: Run the frontend type check after the state-only change**
  - Run: `npx --prefix apps/web tsc --noEmit -p apps/web/tsconfig.app.json`
  - Expected: PASS; rendering still uses the old arrays until Task 2 updates it.

---

### Task 2: Render paginated lists and accessible pagination controls

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx:227-256` for invite/member rendering and controls
- Modify: `apps/web/src/index.css` only if the existing button/layout rules cannot provide compact, wrapping pagination without horizontal overflow
- Test: desktop and mobile browser walkthrough

**Interfaces:**
- Consumes: Task 1’s `paginatedMembers`, `paginatedInvites`, `memberPage`, `invitePage`, `memberPageCount`, and `invitePageCount`.
- Produces: both desktop tables and mobile cards rendering at most 10 rows/items, with shared Vietnamese Previous/Next controls below each list.

- [ ] **Step 1: Replace full-list rendering with the derived page slices**
  - Use `paginatedInvites` in both the desktop invite table and mobile invite cards.
  - Use `paginatedMembers` in both the desktop member table and mobile member cards.
  - Keep existing empty-state checks based on the full filtered/data arrays so page changes do not incorrectly show “no data”.
  - Preserve admin-only actions, existing table/card structure, and current menu callbacks.

- [ ] **Step 2: Add invite pagination controls below both responsive invite branches**
  - Show the control only when `invitePageCount > 1`.
  - Include visible current-page text in Vietnamese (for example, `Trang {invitePage} / {invitePageCount}`), Previous and Next buttons, `aria-label` values in Vietnamese, disabled state at boundaries, and the existing focus-visible styling.
  - Use `ChevronLeft` and `ChevronRight` from the installed `lucide-react` package with visible text labels; icons must not replace accessible text.
  - Ensure the control is outside the table’s horizontal overflow wrapper and wraps safely on narrow screens.

- [ ] **Step 3: Add member pagination controls below both responsive member branches**
  - Show the control only when `memberPageCount > 1`.
  - Use the same accessible Vietnamese Previous/Next pattern and disable buttons at page 1/last page.
  - Keep the count copy explicit: `Hiển thị {paginatedMembers.length} / {visibleMembers.length} thành viên` when filters are active, while retaining the total organization count in the surrounding context.

- [ ] **Step 4: Verify responsive pagination behavior in the browser**
  - Test desktop and mobile with 2, exactly 10, and 11+ members/invites.
  - Assert no page shows more than 10 rows/cards, one-page lists hide pagination, and Next/Previous move to the expected first/last item.
  - At a mobile viewport, assert no page-level horizontal overflow and that controls remain touch-sized and readable.
  - Test a later member page followed by query/role/status changes; expected: page 1 is displayed.
  - Test data reduction while on a later page; expected: page clamps to the last valid page.

- [ ] **Step 5: Run static frontend checks for the pagination rendering**
  - Run: `npm --prefix apps/web run lint`
  - Run: `npx --prefix apps/web tsc --noEmit -p apps/web/tsconfig.app.json`
  - Expected: both PASS without new warnings or errors.

---

### Task 3: Redesign the member action dropdown with icons and preserve menu safety

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx:1-3,92-125,253-254,266-282` for icon imports, trigger relationship, menu item content, and action-close behavior
- Modify: `apps/web/src/index.css:4944-4974` only for menu item/icon alignment, divider, and touch/focus styling if needed
- Test: desktop/browser keyboard and edge-position walkthrough

**Interfaces:**
- Consumes: existing portal-based `MemberMenu`, `openMemberMenu`, `memberMenuAnchor`, `busy`, admin-only rendering, and role/deactivation/reactivation callbacks.
- Produces: compact portal dropdown with these labeled items: `Shield` `Đặt thành Admin`, `User` `Đặt thành Member`, divider, `UserRoundCheck` `Kích hoạt lại` for inactive members, and `UserRoundX` `Vô hiệu hóa` for active members.

- [ ] **Step 1: Add the menu regression walkthrough before changing menu markup**
  - Open the menu from a right-edge and bottom-row trigger and inspect its rectangle; the expected behavior is a fully viewport-visible menu, not clipping inside table overflow.
  - Verify keyboard open, Escape close, trigger focus restoration, and visible text labels; the current menu lacks the requested icon labels and explicit trigger/menu relationship.

- [ ] **Step 2: Add the requested Lucide icons and accessible trigger/menu relationship**
  - Import `UserRoundCheck`, `UserRoundX`, `ChevronLeft`, and `ChevronRight` as needed without adding dependencies; retain existing `Shield`, `User`, and `MoreHorizontal` imports.
  - Add `aria-haspopup="menu"` and a stable `aria-controls` value to the trigger, and give the portal menu a matching stable `id` derived from the member id.
  - Keep `aria-expanded`, admin-only rendering, and existing trigger labels intact.

- [ ] **Step 3: Replace menu item text-only content with icon-plus-text rows**
  - Render the exact action labels from the spec with each icon marked `aria-hidden="true"`.
  - Keep current-role buttons disabled, retain `busy` disabling, and keep inactive/active conditional behavior for reactivation/deactivation.
  - Add a visual divider before the activation/deactivation item; use restrained danger styling for `Vô hiệu hóa`, never color alone as its meaning.
  - Keep the existing portal and viewport-aware fixed positioning; do not add a positioning library.

- [ ] **Step 4: Close the menu when an action is selected without changing confirmation semantics**
  - Close the menu immediately before opening the existing role/deactivation confirmation state; cancellation must leave no stale open dropdown.
  - Preserve successful API calls, confirmation dialogs, pending/busy state, error handling, and focus behavior.
  - Keep Escape and outside-pointer dismissal intact.

- [ ] **Step 5: Verify menu interaction and accessibility in the browser**
  - Open menus at the right and bottom edges and assert the bounding rectangle stays within the viewport.
  - Assert all required labels are visible, icons are decorative beside text, current role is disabled, and admin-only visibility is unchanged.
  - Open with keyboard, press Escape, assert `aria-expanded="false"`, and assert focus returns to the trigger.
  - Select role/deactivation, cancel the confirmation dialog, and assert the menu is closed while the action was not sent.

- [ ] **Step 6: Run static checks after the menu redesign**
  - Run: `npm --prefix apps/web run lint`
  - Run: `npx --prefix apps/web tsc --noEmit -p apps/web/tsconfig.app.json`
  - Expected: both PASS.

---

### Task 4: Final frontend verification and diff review

**Files:**
- Verify: `apps/web/src/pages/MembersPage.tsx`
- Verify: `apps/web/src/index.css`
- No backend files expected

**Interfaces:**
- Consumes: completed pagination and menu changes from Tasks 1–3.
- Produces: production build evidence, final desktop/mobile walkthrough evidence, and a focused diff with no API or tenant-scope changes.

- [ ] **Step 1: Run the required frontend verification commands**
  - Run: `npm --prefix apps/web run lint`
  - Run: `npx --prefix apps/web tsc --noEmit -p apps/web/tsconfig.app.json`
  - Run: `npm --prefix apps/web run build`
  - Expected: all commands PASS.

- [ ] **Step 2: Complete the desktop walkthrough**
  - Verify invite and member counts, page slices, boundary-disabled controls, filter reset, page clamp, and no more than 10 displayed rows.
  - Verify the member menu at right/bottom edges, icon-plus-text actions, confirmation flow, Escape, outside click, and focus restoration.

- [ ] **Step 3: Complete the mobile walkthrough**
  - Verify mobile cards remain the rendered representation for both lists.
  - Verify pagination controls are below the list, usable by touch/keyboard, and do not create page-level horizontal scrolling.

- [ ] **Step 4: Check the final diff and whitespace**
  - Run: `git diff --check`
  - Inspect that only the focused frontend files changed, no backend/API/migration/security scope changed, invite history still does not expose plaintext codes, and no unrelated refactor was introduced.
  - Do not commit or push unless explicitly requested.

## Self-Review Notes

- The current frontend has no identified component-test script or test harness, so browser assertions plus lint/typecheck/build are the smallest honest regression checks for this UI-only change.
- Pagination remains intentionally client-side because the spec explicitly excludes backend pagination and query parameters.
- A separate pagination component is intentionally not introduced; the two list controls are small and keeping them in `MembersPage` follows the existing implementation direction.
- The existing review found that portal coordinates are not recomputed on scroll/resize, stale menu state can survive row replacement, and action selection can leave the menu open; Task 3 explicitly closes the stale-action issue and verifies edge behavior. Scroll/resize recomputation and stale-row cleanup remain risks to inspect during the final review if the browser walkthrough exposes them.

## Spec Coverage Check

- Goals 1–3: Tasks 1–2.
- Goal 4 and action labels/icons: Task 3.
- Goal 5 collision-safe/keyboard behavior: Task 3 and Task 4.
- Goal 6 API, tenant isolation, admin authorization, confirmations, and mobile layout preservation: Tasks 2–4.
- Non-goals and constraints: Global Constraints plus Task 4 diff review.
- Verification requirements: Tasks 1–4 browser/static checks.
