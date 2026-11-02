# Lazy Chat Session Creation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a lazy (draft-first) chat session creation flow so that clicking "Cuộc trò chuyện mới" does not persist an empty session to the database until the first question is sent.

**Architecture:** Switch `ChatPage` to treat `selectedId === null` as a draft chat session rather than an empty unselected state. Keep `ChatInput` accessible in draft mode, and defer calling `backendCreateChatSession()` until the first message is submitted via `handleSendQuestion()`. Reloading prior to sending any message discards the uncommitted draft with no orphaned records in the backend.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React

**Spec:** `docs/superpowers/specs/2026-11-02-lazy-chat-creation-design.md`

## Global Constraints
- Preserve existing RAG API contracts and types (`ChatMessage`, `ChatSession`, `Session`).
- Maintain zero backend schema modifications.
- Minimal effective diff (YAGNI): modify only `apps/web/src/pages/ChatPage.tsx`.

## Review Focus
- Clicking "Cuộc trò chuyện mới" multiple times must not trigger multiple `POST /v1/chat/sessions` requests.
- Submitting a question in draft mode (`selectedId === null`) must create the session, send the question, update the sidebar list, and select the newly created session.
- Submitting a question in an existing session (`selectedId !== null`) must continue appending messages to that session as before.
- When `sessions` list is empty upon initial page load, the page must directly present the draft chat view with `ChatInput` ready.
- Reloading the browser while on an empty draft chat must cleanly load existing sessions (or a clean draft state) without lingering empty chats.

---

### Task 1: Implement Draft Mode and Lazy Session Creation in ChatPage

**Files:**
- Modify: `apps/web/src/pages/ChatPage.tsx:40-110`

**Interfaces:**
- Consumes:
  - `backendCreateChatSession(): Promise<ChatSession>` from `@/lib/backendApi`
  - `backendSendMessage(id: string, content: string): Promise<ChatMessage>` from `@/lib/backendApi`
  - `backendChatMessages(id: string): Promise<ChatMessage[]>` from `@/lib/backendApi`
- Produces:
  - UI draft state (`selectedId === null`) allowing immediate typing and sending.

- [x] **Step 1: Update `onNewChat` in `ChatPage.tsx` to switch to draft mode without calling backend**

```typescript
function onNewChat() {
  setSelectedId(null);
  setInput("");
  setError(null);
}
```

- [x] **Step 2: Update `handleSendQuestion` in `ChatPage.tsx` to lazily create session if `selectedId === null`**

When `selectedId === null` (or `!selected`):
1. Call `const created = await backendCreateChatSession();`
2. Call `const answer = await backendSendMessage(created.id, question);`
3. Fetch or construct message pair (`question` + `answer`), add `{ ...created, title: question.slice(0, 200), messages: [...] }` to `sessions` state.
4. Set `selectedId = created.id`.

- [x] **Step 3: Update ChatPage UI rendering when `selected === null` (Draft view)**

In the chat window (`lg:col-span-9`):
- Instead of showing `<div className="docite-empty flex-1">...</div>` with disabled/hidden input:
  - If `selectedId === null` (draft mode):
    - Render a clean welcome screen with a bot/sparkle icon, title "Bắt đầu cuộc trò chuyện mới", and helpful description.
    - Render `ChatInput` enabled with prompt placeholder.
    - Render footer with RAG indicator.
  - If `selected` is present:
    - Render existing message bubbles, loader, `ChatInput`, and footer.

- [x] **Step 4: Verify TypeScript compilation and linter**

Run: `npm --prefix apps/web run build`
Expected: PASS (Exit code 0, 0 type errors)

Run: `npm --prefix apps/web run lint`
Expected: PASS (Exit code 0, 0 lint errors)

- [ ] **Step 5: Commit changes**

```bash
git add apps/web/src/pages/ChatPage.tsx
git commit -m "feat(chat): lazy create chat session on first message"
```

