# Chat History Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add private per-user chat search, ChatGPT-style ellipsis actions for rename/delete, centered dialogs, and server-enforced rename/delete APIs without adding unrequested menu features.

**Architecture:** Extend the existing user- and tenant-scoped chat router with ownership-protected PATCH/DELETE endpoints and a durable `title_manually_set` flag. Extend the existing `ConversationHistory` and `ChatPage` components with client-side title search, an accessible per-item action menu, centered rename form, and existing confirmation dialog reuse. Keep compact landing history unchanged.

**Tech Stack:** FastAPI, SQLAlchemy 2 async, Alembic, PostgreSQL, React 19, TypeScript, React Router, Tailwind CSS 4, lucide-react, native HTML `<dialog>`.

**Spec:** `docs/superpowers/specs/2026-11-01-chat-history-management-design.md`

## Global Constraints

- Every chat operation must enforce both authenticated `user_id` and dependency-derived `tenant_id`.
- Access to another user's chat returns `404`; admin has no chat-history privilege over members.
- Keep message/session cascade deletion and existing tenant foreign-key constraints.
- Rename titles are trimmed, non-empty, and at most 200 characters.
- UI strings remain Vietnamese: `Đổi tên`, `Xóa`, `Hủy`.
- The menu contains only rename and delete; do not add Pin, Lock chat, Share, Archive, or Move to project.
- Reuse existing dependencies and components; do not add a dropdown/UI library.
- Controls must support mouse hover, keyboard focus, Escape, and touch; action clicks must not select the chat.
- All project dialogs must explicitly center with `margin: auto`; mobile Playwright verification is not required.

## Review Focus

- A forged or cross-user session ID must not rename/delete a session owned by another user; API tests in Task 1 cover both owner and non-owner paths.
- A manually renamed session must keep its title after a later message; Task 1 covers the persistence flag and send-message branch.
- Deleting a session must delete its messages and leave no selectable stale session; Task 1 and Task 3 cover backend cascade and frontend selection.
- Empty/whitespace and overlong rename titles must be rejected without changing the stored title; Task 1 covers validation.
- Menu actions must remain keyboard/touch accessible and must not accidentally select the chat; Task 2 records focused browser smoke cases because no frontend component-test runner exists.

---

### Task 1: Ownership-Protected Chat Rename/Delete Backend

**Files:**
- Modify: `apps/api/app/models/chat_session.py`
- Create: `apps/api/app/db/migrations/versions/<timestamp>_add_chat_session_manual_title.py`
- Modify: `apps/api/app/api/v1/chat.py`
- Modify: `apps/api/tests/unit/test_schema.py`
- Create or modify: `apps/api/tests/integration/test_chat.py`
- Modify: `docs/api-contract.md`
- Modify: `docs/tenancy-and-privacy.md` if the existing contract section needs the new cases

**Interfaces:**
- Consumes: existing `_get_owned_session(session_id, user_id, tenant_id, session)` and `ChatSession`/`Message` cascade constraints.
- Produces: `PATCH /v1/chat/sessions/{session_id}` accepting `{"title": string}` and returning the normal session payload; `DELETE /v1/chat/sessions/{session_id}` returning `204`; `ChatSession.title_manually_set: Mapped[bool]`.

- [ ] **Step 1: Write failing schema and API tests**

  Add tests asserting:
  - `chat_sessions.title_manually_set` is non-null with a false default.
  - The owner can rename their session to a trimmed title and receives the updated payload.
  - Whitespace-only and overlong titles return `422` and do not modify the title.
  - A different user in the same tenant receives `404` for both PATCH and DELETE.
  - An admin/member pair cannot cross-access each other's sessions.
  - The owner can delete their session, receives `204`, and its messages are deleted through the existing cascade.
  - After a manual rename, sending a message does not replace the manual title.

- [ ] **Step 2: Run the focused API tests and verify the expected failure**

  Run from `apps/api/`:
  `pytest tests/unit/test_schema.py tests/integration/test_chat.py -v`

  Expected: FAIL because the column, endpoints, and behavior do not exist yet. If the integration fixture/database is unavailable, record that environment limitation and use the repository's established test setup rather than weakening the assertions.

- [ ] **Step 3: Add the durable manual-title flag and migration**

  Add `title_manually_set` to `ChatSession` as a non-null boolean with Python and server defaults of `False`. Create an Alembic migration that adds the same non-null column with a database default, and removes it on downgrade. Do not alter existing foreign keys, indexes, or message cascade constraints.

- [ ] **Step 4: Add validated ownership-protected endpoints**

  In `chat.py`, add a small request schema or equivalent validation for `title`, trim it, reject empty values and values longer than 200 characters with `422`, call `_get_owned_session` before mutation, set `title_manually_set = True`, commit, and return `_session_payload`. Add DELETE using the same helper, delete the session, commit, and return `204`.

- [ ] **Step 5: Preserve automatic titles only for non-manually-renamed chats**

  Change the send-message title assignment to update `chat_session.title = content[:200]` only when `title_manually_set` is false.

- [ ] **Step 6: Update API/privacy documentation**

  Document PATCH and DELETE request/response behavior, title validation, `204`, and the rule that cross-user access returns `404` even within the same tenant.

- [ ] **Step 7: Run focused tests and database checks**

  Run:
  - `pytest tests/unit/test_schema.py tests/integration/test_chat.py -v`
  - `alembic check`
  - `ruff check app tests`
  - `ruff format --check app tests`

  Expected: all relevant tests and checks pass.

---

### Task 2: Accessible Chat History Menu and Centered Rename UI

**Files:**
- Modify: `apps/web/src/components/chat/ConversationHistory.tsx`
- Modify: `apps/web/src/components/ConfirmDialog.tsx` only if required for dialog lifecycle/accessibility
- Modify: `apps/web/src/index.css`
- Create: `apps/web/src/components/chat/RenameChatDialog.tsx` if a separate component keeps the existing page readable

**Interfaces:**
- Consumes: `ChatSession[]`, selected ID, and callbacks supplied by `ChatPage`.
- Produces: `ConversationHistory` callbacks for `onRename(session)`, `onDelete(session)`, and title search behavior; a non-compact menu with icon actions and no controls in compact mode.

- [ ] **Step 1: Establish the existing frontend verification boundary**

  Confirm `apps/web/package.json` has no component-test runner. Record that behavior-level frontend verification will use TypeScript, lint, production build, and desktop browser smoke checks rather than introducing a new test framework for this localized UI change.

- [ ] **Step 2: Implement title search and per-item action menu**

  Add a search input to non-compact history and filter by `session.title` case-insensitively. For each non-compact item, add a `MoreHorizontal` button that is visible on item hover/focus, has an accessible label, and opens a small menu beside the item. Use `Pencil` for `Đổi tên` and `Trash2` for `Xóa`; style delete icon/text with the existing danger token/color. Keep the menu limited to the two requested actions, close it on selection/Escape/outside click, and stop propagation from action controls so selecting a menu action does not select the chat. Ensure compact mode renders the existing showcase history without management controls.

- [ ] **Step 3: Add the centered rename form**

  Implement a controlled native `<dialog>` form with the selected chat title as the initial value, trim validation, a 200-character limit, Vietnamese labels, cancel behavior, Escape handling, and submit/cancel callbacks. Disable submit while saving if the parent exposes a saving state. The dialog must use the shared `.docite-dialog` styles and remain centered.

- [ ] **Step 4: Make project dialog centering explicit**

  Add `margin: auto` to `.docite-dialog` without changing the existing overlay, animation, or responsive width behavior. Verify the existing document/member confirmation dialogs continue using the same centered style.

- [ ] **Step 5: Run frontend static checks**

  Run from `apps/web/`:
  - `npx tsc --noEmit -p tsconfig.app.json`
  - `npm run lint`
  - `npm run build`

  Expected: all commands pass.

---

### Task 3: ChatPage API Wiring and Delete Selection Behavior

**Files:**
- Modify: `apps/web/src/lib/backendApi.ts`
- Modify: `apps/web/src/pages/ChatPage.tsx`
- Modify: `apps/web/src/components/chat/ConversationHistory.tsx` as needed to connect exact callback types
- Modify: `apps/web/src/components/chat/RenameChatDialog.tsx` if created in Task 2

**Interfaces:**
- Consumes: backend endpoints from Task 1 and menu/dialog callbacks from Task 2.
- Produces: `backendRenameChatSession(id: string, title: string): Promise<ChatSession>` and `backendDeleteChatSession(id: string): Promise<void>`; synchronized local session state after successful mutation.

- [ ] **Step 1: Add API contract calls and a failing type/behavior check**

  Add the two API functions using the existing `apiRequest` helper: PATCH with JSON `{ title }`, and DELETE with no response body. Pin the expected paths/methods through the existing API typing/build convention; if no frontend test harness exists, use the TypeScript compiler and browser network inspection during Task 4 rather than adding a test dependency.

- [ ] **Step 2: Wire rename flow in `ChatPage`**

  Track the session selected for rename and dialog saving/error state. On successful rename, replace only that session's title in `sessions`; on failure, retain the old title and show `apiErrorMessage`. Pass the rename callback into `ConversationHistory` and render the centered rename dialog.

- [ ] **Step 3: Wire delete confirmation and state update**

  Track the session selected for deletion and reuse `ConfirmDialog`. On successful deletion, remove the session from local state; if it was selected, select the first remaining session or `null` when none remain. On failure, retain the session and show the API error. Close the menu and confirmation state after the operation.

- [ ] **Step 4: Stop client-side send logic from overwriting manual names**

  After sending a message, refresh messages as currently implemented but update the local title from the question only when the session has not been manually renamed. Prefer the server's session payload/state if available; do not expose `title_manually_set` to the UI unless necessary.

- [ ] **Step 5: Run frontend checks**

  Run:
  - `npx tsc --noEmit -p tsconfig.app.json`
  - `npm run lint`
  - `npm run build`

  Expected: all commands pass.

---

### Task 4: Desktop Browser Verification and Full Regression Checks

**Files:**
- Modify: none unless verification exposes an implementation defect.
- Test evidence: browser smoke notes and command output; no mobile Playwright requirement.

**Interfaces:**
- Consumes: completed backend and frontend behavior from Tasks 1–3.
- Produces: verified evidence for private chat management, menu styling/accessibility, centered dialogs, and regression safety.

- [ ] **Step 1: Verify admin and member ownership behavior in a desktop browser**

  For two users in the same organization, verify each sees only their own sessions. Confirm an admin cannot see, rename, or delete a member's session and a member cannot see, rename, or delete an admin's session. Confirm the network responses for unauthorized IDs are `404`.

- [ ] **Step 2: Verify the menu interaction and visual treatment**

  Confirm desktop hover/focus reveals `...`; keyboard focus and Enter/Space open it; the menu appears beside the item with thin lucide-style icons, divider treatment where rendered, and red `Xóa`. Confirm clicking `...` does not select a different chat, Escape/outside click closes the menu, and touch-equivalent activation works in the desktop browser emulator only if convenient.

- [ ] **Step 3: Verify rename/delete dialogs**

  Confirm rename opens a centered form, rejects blank/overlong input, preserves manual titles after a later question, and updates the list immediately after success. Confirm delete opens a centered confirmation popup, removes the session and messages, selects the first remaining session, and shows the empty state when the last session is removed.

- [ ] **Step 4: Verify existing dialogs and compact history**

  Confirm document deletion and member invite confirmation remain centered. Confirm the landing-page compact history does not show search, ellipsis, rename, or delete controls.

- [ ] **Step 5: Run the complete project checks**

  Run from `apps/api/`:
  - `pytest tests/ -v`
  - `ruff check .`
  - `ruff format --check .`
  - `alembic check`

  Run from `apps/web/`:
  - `npm run lint`
  - `npx tsc --noEmit -p tsconfig.app.json`
  - `npm run build`

  Expected: all applicable checks pass; report any unavailable integration service or skipped browser case explicitly.

---
