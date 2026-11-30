# Members Table Overflow & Popover Layout Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the members tab’s clipped table, unnecessary nested scrolling, distorted columns, and unsafe action-menu positioning without changing its API or authorization behavior.

**Architecture:** Keep the existing `MembersPage` and `MemberMenu` implementation. Make the members panel and desktop table use one predictable layout/overflow context, add explicit table sizing and wrapping rules, and render the member action menu in a collision-safe way that remains keyboard accessible. Keep mobile cards and all existing member actions unchanged except for shared menu behavior.

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 4, existing CSS tokens, `lucide-react`, Playwright/browser verification if available.

**Spec:** `docs/superpowers/specs/2026-11-01-members-invites-tabs-design.md`

## Global Constraints

- Keep the existing route `/app/members`, sidebar item, two tabs, API endpoints, and frontend-only member filtering.
- Keep tenant identity server-derived and preserve backend authorization as the source of truth.
- Do not expose member-management controls to non-admin sessions.
- Do not add backend endpoints, migrations, pagination, a component library, or a new dependency.
- Keep Vietnamese user-visible strings and explicit textual status labels; never rely on color alone.
- Keep the responsive mobile card presentation and avoid horizontal overflow at supported mobile widths.
- Do not commit or push unless explicitly requested.

## Review Focus

- A short member list must render at natural height without an empty vertical scrollbar or clipped header.
- A long member list must scroll in one deliberate container; the table header and rows must remain aligned.
- Long emails and narrow desktop widths must wrap or constrain safely without pushing the action column off-screen.
- An action menu opened on the rightmost or bottom row must remain fully visible and must not be clipped by table overflow.
- Keyboard users must be able to open the menu, see its expanded state, dismiss it with Escape, and retain visible focus.

---

### Task 1: Reproduce and isolate the members-panel overflow

**Files:**
- Inspect: `apps/web/src/pages/MembersPage.tsx`
- Inspect/modify: `apps/web/src/index.css` only if the reproduction identifies a shared rule causing the defect
- Test: desktop browser walkthrough at the current reproduction viewport

**Interfaces:**
- Consumes: existing `members` tab markup, `.docite-members-panel`, `.docite-table`, table wrapper classes, and `MemberMenu`.
- Produces: a documented reproduction baseline and the smallest confirmed set of layout rules to change in Tasks 2–4.

- [ ] **Step 1: Reproduce the reported desktop state before editing**
  - Run the web app using the repository’s existing frontend start command.
  - Open `/app/members`, select `Thành viên`, and verify the current screenshot symptoms: clipped/missing table header or first row, unnecessary scrollbar for a short list, and action-menu overlap/clipping.
  - Record the viewport size, visible member count, and the nearest ancestor that establishes scrolling or clipping using browser inspection.

- [ ] **Step 2: Check the layout DOM and computed overflow rules**
  - Inspect the members panel, table wrapper, table, row action container, and any shared panel ancestor.
  - Identify every `overflow`, `height`, `min-height`, `max-height`, `position`, and `z-index` rule affecting the table and menu.
  - Confirm whether the issue is caused by nested vertical scrolling, an overflow-hidden ancestor, table width expansion, or a combination.

- [ ] **Step 3: Write the reproduction result in the implementation notes or task ledger**
  - Capture the exact rule(s) that explain the screenshot rather than changing unrelated global layout styles.
  - If the shared `.docite-table-shell` is not used by this members table, leave it unchanged.

- [ ] **Step 4: Verify the baseline is actually failing**
  - Confirm at least one observable failure from the Review Focus is present before implementation.
  - Expected: the current build reproduces the reported layout defect; no product behavior or API error is required for this visual failure.

---

### Task 2: Make the members panel and table use a predictable responsive layout

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx` member-tab markup
- Modify: `apps/web/src/index.css` members/table rules
- Test: desktop and narrow-width browser walkthrough

**Interfaces:**
- Consumes: the confirmed overflow causes from Task 1.
- Produces: a members panel whose short lists use natural height, whose long lists have one intentional scroll context, and whose desktop table header/rows share the same width model.

- [ ] **Step 1: Add the smallest layout regression check before changing production markup**
  - In the browser, use a short list of two members and assert that the members panel’s table wrapper has no unnecessary vertical scroll (`scrollHeight` is not materially greater than `clientHeight`) and that the table header is visible.
  - Use a longer fixture or repeated test data to assert that scrolling, when needed, is provided by one wrapper rather than multiple nested vertical containers.
  - Expected before the fix: the short-list assertion reproduces the scrollbar/clipping failure or the header visibility failure.

- [ ] **Step 2: Simplify the desktop table wrapper**
  - Keep horizontal overflow available only where the table genuinely exceeds the viewport.
  - Remove or avoid any member-specific vertical height rule that creates a scroll region for a short list.
  - If a long-list threshold is needed, apply it to one explicit wrapper around the table, not both the panel and table descendants.
  - Do not change the mobile `sm:hidden` card path.

- [ ] **Step 3: Establish a stable table width model**
  - Give the members table a minimum width only sufficient to preserve readable columns at desktop/tablet sizes.
  - Use a fixed or explicit column model for the member, role, status, date, and action columns so header and body cells cannot drift.
  - Keep the action column narrow and right-aligned without allowing it to force the member column off-screen.

- [ ] **Step 4: Implement the minimal CSS changes using existing tokens**
  - Update only the members/table selectors needed for overflow, width, padding, and wrapping.
  - Preserve existing border, typography, spacing, and light-mode tokens.
  - Do not globally rewrite `.docite-table` if a members-specific rule can solve the defect.

- [ ] **Step 5: Verify the layout regression check passes**
  - Re-run the short-list and long-list browser assertions.
  - Expected: the short list has natural height and a visible header; the long list has at most one intentional scroll context; table columns remain aligned.

---

### Task 3: Constrain member identity content and improve filter proportions

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx` member table cell/filter toolbar markup
- Modify: `apps/web/src/index.css` only for member identity/table-cell rules if needed
- Test: desktop widths, long email fixture, narrow responsive width

**Interfaces:**
- Consumes: stable table layout from Task 2.
- Produces: readable member identity cells and filter controls that wrap without causing table or page overflow.

- [ ] **Step 1: Add the long-content regression case**
  - Render or use a member with a long email address and assert that the email can wrap within the member cell without increasing the page’s horizontal overflow beyond the table’s intentional wrapper.
  - Resize to a supported narrow desktop/tablet width and assert that filter controls remain within the viewport.
  - Expected before the fix: a long email or filter control can distort the table or introduce unwanted page-level horizontal overflow.

- [ ] **Step 2: Add a constrained identity wrapper**
  - Wrap member name/email content in a shrinkable cell child with `min-width: 0` and `overflow-wrap: anywhere` or the existing project equivalent.
  - Preserve the full email as readable text; do not truncate without an accessible disclosure.

- [ ] **Step 3: Adjust the filter grid minimally**
  - Keep the search field as the flexible column and keep role/status controls at usable widths.
  - Allow the toolbar to wrap at narrow widths instead of forcing a fixed desktop grid to overflow.
  - Preserve visible labels and existing filtering behavior.

- [ ] **Step 4: Verify content and responsive behavior**
  - Expected: long emails wrap inside the member column, no page-level horizontal scrollbar appears at supported widths, and the filter toolbar remains touch-friendly and readable.

---

### Task 4: Make the member action menu collision-safe and keyboard-safe

**Files:**
- Modify: `apps/web/src/pages/MembersPage.tsx` `MemberMenu` and menu state/handlers
- Modify: `apps/web/src/index.css` only if a menu surface class is needed
- Test: desktop browser interaction and keyboard walkthrough

**Interfaces:**
- Consumes: existing `openMemberMenu`, `setOpenMemberMenu`, `busy`, role-change/deactivate/reactivate callbacks, and admin-only rendering.
- Produces: an action menu that is fully visible near table edges, preserves existing action callbacks, and supports Escape/outside dismissal with correct ARIA state.

- [ ] **Step 1: Add the menu interaction regression cases**
  - Open the menu for the rightmost row and assert that its bounding rectangle stays within the viewport or the intended panel bounds.
  - Open the menu for the bottom row and assert that it is not clipped by the table wrapper.
  - With keyboard focus on the trigger, press Enter/Space to open, press Escape to close, and assert `aria-expanded` changes accordingly.
  - Expected before the fix: `right-0` positioning and the table overflow context can clip or overlap the menu; Escape dismissal is not guaranteed.

- [ ] **Step 2: Choose the smallest safe positioning strategy**
  - Prefer rendering the open menu outside the table’s overflow clipping context, using an existing React portal/browser API only if the current inline structure cannot guarantee visibility.
  - Otherwise, use a menu placement that can switch above/left based on available space and ensure the containing context has no clipping rule.
  - Do not add a positioning dependency.

- [ ] **Step 3: Preserve action semantics and admin boundaries**
  - Keep the menu rendered only for `session?.role === "admin"`.
  - Keep the existing role-change confirmation, deactivation confirmation, reactivation action, pending-state disabling, and API error handling unchanged.
  - Closing the menu must not submit or trigger an action by itself.

- [ ] **Step 4: Add dismissal and focus behavior**
  - Close the menu on Escape and on an outside pointer interaction.
  - Keep the trigger’s visible focus style and `aria-expanded` state accurate.
  - Ensure the menu has an accessible label/relationship and does not rely on hover.
  - Return focus to the trigger when Escape closes the menu if that is compatible with the existing dialog flow.

- [ ] **Step 5: Verify menu behavior**
  - Expected: the menu remains fully visible at right/bottom edges, can be operated by keyboard, closes predictably, and all existing actions still reach the same confirmation/API paths.

---

### Task 5: Final frontend verification and visual walkthrough

**Files:**
- Verify: `apps/web/src/pages/MembersPage.tsx`
- Verify: `apps/web/src/index.css`
- No backend files expected

**Interfaces:**
- Consumes: completed layout and menu changes from Tasks 2–4.
- Produces: verified frontend checks and a record of any environment limitations.

- [ ] **Step 1: Run frontend static checks**
  - Run from the repository root:
    - `npm --prefix apps/web run lint`
    - `npx --prefix apps/web tsc --noEmit -p apps/web/tsconfig.app.json`
    - `npm --prefix apps/web run build`
  - Expected: all commands pass without new warnings or errors.

- [ ] **Step 2: Walk through the desktop layout**
  - At the screenshot-like desktop width, verify:
    - table header and first row are visible;
    - short lists have no unnecessary vertical scrollbar;
    - columns align;
    - long emails wrap safely;
    - filters remain aligned;
    - right/bottom menus are not clipped;
    - unused fixed-height whitespace is gone or reduced to the existing design spacing.

- [ ] **Step 3: Walk through responsive and keyboard states**
  - Verify the narrow mobile layout still uses stacked cards with the same member information/actions.
  - Verify no page-level horizontal scrolling is introduced.
  - Verify tab switching, search/filter reset, menu opening, Escape dismissal, confirmation dialogs, and loading/error feedback.

- [ ] **Step 4: Check the final diff**
  - Run `git diff --check`.
  - Inspect that only the focused frontend files changed and that no API, tenant, role, or invite behavior was altered.
  - Do not commit or push unless explicitly requested.

## Self-Review Notes

- The plan intentionally does not add automated component tests because the current frontend has no identified test harness; browser assertions and the required lint/typecheck/build checks are the smallest honest verification for this CSS/positioning defect.
- The plan does not change the backend or API client because the screenshot defects are caused by frontend layout and menu positioning, not data or authorization behavior.
- If Task 1 proves the screenshot came from a shared shell rule outside the listed members selectors, update only that shared rule after confirming its other consumers, and record the scope decision before editing.
