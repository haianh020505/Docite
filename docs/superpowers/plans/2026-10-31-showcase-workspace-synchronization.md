# Showcase Workspace Synchronization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the landing-page Showcase follow the requested upload/chat/citation timeline, anchor its simulated cursor to real DOM targets, and share presentational workspace components with the real Chat/Documents screens.

**Architecture:** Keep API and page-level state in `HeroSection`, `ChatPage`, and `DocumentsPage`; extract stateless workspace views into `components/workspace/`. The Showcase supplies deterministic demo data and timeline callbacks, while real pages supply their existing API/mock data. The Showcase timeline separates draft input, sent user message, answer, citation expansion, and related-source visibility.

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 4, existing CSS classes in `apps/web/src/index.css`, Lucide icons.

**Spec:** `docs/superpowers/specs/2026-10-31-workspace-showcase-design.md`

## Global Constraints

- Keep API/backend, router, tenancy rules, and existing API contracts unchanged.
- Do not add a UI library or make the Showcase call the real API.
- Keep user-visible strings in Vietnamese and preserve the existing light-mode design tokens.
- Use `data-showcase-target` names exactly: `dropzone`, `explorer-file-row`, `explorer-open-btn`, `new-chat-btn`, `chat-input`, `chat-send-btn`, `citation-chip`.
- Never position the simulated cursor with percentage coordinates or a static fallback target position.
- Run frontend lint, TypeScript validation, and production build before completion.

## Review Focus

- Draft question versus sent message: while typing, the thread must remain empty; after send, the input must be empty and the user bubble must appear exactly once. Pin this in the Showcase state/timeline test or a deterministic interaction test in Task 4.
- Answer/citation timing: the related-source card must appear as soon as the answer citation exists, even before the citation chip is expanded. Pin this in Task 3's source-panel test.
- Responsive cursor positioning: after resize, cursor coordinates must be recalculated from the target and Showcase container rectangles. Pin this in Task 2's hook test.
- Explorer and document metadata spacing: file name, size, status badge, quota, navigation items, and footer buttons must remain separate semantic elements. Pin target attributes and rendered labels in Task 1 tests.
- Real-page reuse: Chat and Documents must render the shared presentational components without changing existing send/upload behavior. Pin component prop contracts and run the existing frontend checks in Task 5.

---

### Task 1: Define shared workspace presentational components

**Files:**
- Create: `apps/web/src/components/workspace/WorkspaceShell.tsx`
- Create: `apps/web/src/components/workspace/WorkspaceSidebar.tsx`
- Create: `apps/web/src/components/workspace/ChatThreadView.tsx`
- Create: `apps/web/src/components/workspace/DocumentDropzoneView.tsx`
- Create: `apps/web/src/components/workspace/RelatedSourcesPanel.tsx`
- Create: `apps/web/src/components/workspace/index.ts`
- Modify: `apps/web/src/components/chat/ChatInput.tsx`
- Modify: `apps/web/src/components/CitationChip.tsx`
- Test: `apps/web/src/components/workspace/__tests__/workspace-components.test.tsx` if the existing test setup supports component tests; otherwise verify through TypeScript/build and retain a documented manual check.

**Interfaces:**
- `WorkspaceSidebar` consumes `{ sessions: ChatSession[]; selectedId: string | null; onSelect?: (id: string) => void; onNewChat?: () => void; compact?: boolean; newChatTarget?: string }`.
- `ChatThreadView` consumes `{ messages: ChatMessage[]; loading?: boolean; loadingLabel?: string; citationOpen?: boolean; onCitationClick?: () => void; emptyState?: ReactNode }` and renders `MessageBubble`.
- `DocumentDropzoneView` consumes `{ quotaLabel: string; uploadPrompt: string; uploadHint: string; onClick?: () => void; onDrop?: (file: File) => void; inputRef?: RefObject<HTMLInputElement | null>; target?: string }`.
- `RelatedSourcesPanel` consumes `{ title: string; emptyTitle: string; emptyHint: string; source?: { title: string; meta: string; excerpt?: string }; active?: boolean }`.
- `WorkspaceShell` composes sidebar, main content, and sources panel without knowing API details.
- `ChatInput` gains optional `inputTarget?: string` and `sendTarget?: string`; it adds the corresponding data attributes without changing normal form behavior.
- `CitationChip` gains optional `target?: string`; it adds the data attribute to the citation button.

- [ ] **Step 1: Add failing component contract tests** asserting shared components render separate semantic regions, required Vietnamese labels, and the exact target attributes.
- [ ] **Step 2: Run the focused frontend test command or typecheck** and confirm the new tests fail because the components/contracts do not exist.
- [ ] **Step 3: Implement the stateless components and optional target props** using existing classes where possible; use flex/grid containers with explicit `gap`, and keep file metadata/status/quota in separate elements.
- [ ] **Step 4: Run the focused tests/typecheck** and confirm the shared component contract passes.
- [ ] **Step 5: Commit** with `feat(web): add shared workspace presentation components`.

### Task 2: Implement DOM-anchored Showcase cursor and explorer targets

**Files:**
- Modify: `apps/web/src/components/landing/HeroSection.tsx`
- Modify: `apps/web/src/index.css`
- Test: `apps/web/src/components/landing/__tests__/showcase-cursor.test.tsx` or the closest supported frontend test location.

**Interfaces:**
- Create or retain a `useShowcaseCursor(targetName: string | undefined, containerRef: RefObject<HTMLDivElement | null>)` hook returning `{ x: number; y: number }` and recalculating on initial render, `resize`, and target/container layout changes.
- `SimulatedCursor` consumes the hook position and `pressed` state and renders exactly one pointer SVG with `pointer-events-none`, `z-index`, `translate3d`, and a smooth transform transition.
- `DemoExplorer` marks its first file row with `data-showcase-target="explorer-file-row"` and its open button with `data-showcase-target="explorer-open-btn"`; explorer navigation/footer use semantic flex/grid spacing.

- [ ] **Step 1: Add a failing cursor test** that supplies mocked target/container rectangles and asserts the cursor is centered relative to the container; add assertions for the two explorer target names.
- [ ] **Step 2: Run the focused test/typecheck** and confirm it fails against the current target mapping/static behavior.
- [ ] **Step 3: Implement the hook and target attributes**; use `getBoundingClientRect()` subtraction, `requestAnimationFrame`/resize cleanup, and CSS transform transition `650–700ms` with the existing easing family. Keep click scale/ripple visual state localized to the cursor.
- [ ] **Step 4: Run the focused test/typecheck** and verify resize recalculation and target attributes pass.
- [ ] **Step 5: Commit** with `fix(web): anchor showcase cursor to workspace targets`.

### Task 3: Correct Showcase timeline state and shared rendering

**Files:**
- Modify: `apps/web/src/components/landing/HeroSection.tsx`
- Modify: `apps/web/src/components/chat/MessageBubble.tsx` only if needed to pass citation target props through.
- Modify: `apps/web/src/components/CitationChip.tsx`
- Test: `apps/web/src/components/landing/__tests__/showcase-timeline.test.tsx` or the closest supported frontend test location.

**Interfaces:**
- Replace the overloaded `question`/derived rendering with explicit demo state fields: `draftQuestion`, `sentQuestion`, `answerText`, `citationOpen`, and `relatedSourceVisible` (local state or equivalent deterministic derivation).
- The timeline must preserve this sequence: empty upload → explorer open → file row selected → open/upload processing → ready document → empty chat/new chat → input typing → send clears draft and creates sent message → 0.7s search/loading → answer plus citation and source → citation expansion/highlight.
- Add exact targets to dropzone, new-chat button, chat input, send button, and citation chip.
- Render the shared workspace components from Task 1 in the Showcase; demo-only explorer/timeline orchestration remains in `HeroSection`.

- [ ] **Step 1: Add failing timeline tests** asserting no user bubble during typing, input clears on send, the sidebar title changes after send, and the related source appears with the citation before expansion.
- [ ] **Step 2: Run the focused tests/typecheck** and confirm the current implementation fails these assertions.
- [ ] **Step 3: Implement the explicit state model and sequential transitions**; make the send callback atomically clear the draft and set `sentQuestion`, keep the answer absent during loading, and derive source visibility from answer citation rather than citation expansion.
- [ ] **Step 4: Run focused tests/typecheck** and verify all timeline assertions pass.
- [ ] **Step 5: Commit** with `fix(web): sequence showcase chat and citation states`.

### Task 4: Reuse shared workspace views in real Chat and Documents pages

**Files:**
- Modify: `apps/web/src/pages/ChatPage.tsx`
- Modify: `apps/web/src/pages/DocumentsPage.tsx`
- Modify: `apps/web/src/components/chat/ConversationHistory.tsx` only if needed to adapt the shared sidebar contract.
- Modify: `apps/web/src/components/chat/NewConversationButton.tsx` only if needed to expose the shared new-chat target.

**Interfaces:**
- `ChatPage` remains responsible for session lookup, message persistence, loading, and send callback; it renders shared sidebar/thread/input presentation where compatible.
- `DocumentsPage` remains responsible for upload/delete/quota state; it renders the shared dropzone presentation for the upload area while retaining admin checks and file input handling.
- Real pages must not receive or select tenant identity from UI input.

- [ ] **Step 1: Add/adjust integration-level assertions or type-level usage checks** showing ChatPage and DocumentsPage consume the shared components and preserve their existing callbacks.
- [ ] **Step 2: Run the frontend typecheck** and confirm any prop mismatches are exposed before implementation is considered complete.
- [ ] **Step 3: Replace duplicated presentational markup with shared components** while preserving existing API/mock behavior, accessibility labels, admin-only upload behavior, and Vietnamese copy.
- [ ] **Step 4: Run focused checks and manually inspect the real Chat/Documents routes** at desktop and narrow widths if the app can be launched.
- [ ] **Step 5: Commit** with `refactor(web): reuse workspace presentation in app pages`.

### Task 5: Styling, responsive verification, and final validation

**Files:**
- Modify: `apps/web/src/index.css`
- Modify: `apps/web/src/components/landing/HeroSection.tsx` or workspace components only for final verified fixes.
- Modify: `docs/reports/<corresponding-report>.md` only if this work item maps to an existing planned report.

**Interfaces:**
- Preserve existing design tokens and class naming conventions; do not add unrelated visual redesign.
- Ensure buttons/toggles, explorer navigation/footer, document status metadata, source card, cursor, and citation highlight remain legible at responsive widths.

- [ ] **Step 1: Run `npm run lint` from `apps/web/` and fix only errors caused by this work.**
- [ ] **Step 2: Run `npx tsc --noEmit -p tsconfig.app.json` and fix all type errors.**
- [ ] **Step 3: Run `npm run build` and confirm the Vite production bundle succeeds.**
- [ ] **Step 4: Launch the frontend if available and verify the four Showcase steps at desktop and a narrow viewport; inspect the cursor target alignment, empty/source panels, input clearing, and spacing.
- [ ] **Step 5: Update the planned report with objectives, implementation, evidence, measured results, and unresolved risks if the repository’s staged plan assigns this work item a report.**
- [ ] **Step 6: Commit** with `test(web): validate synchronized showcase workspace flow`.

## Self-review checklist

- All five reported defects map to Tasks 1–3 and are covered by the Review Focus checks.
- The plan preserves the existing API and page-level responsibilities while putting shared rendering in `components/workspace/`.
- Exact target names and explicit state fields are consistent across tasks.
- No task assumes a frontend test runner that is not currently configured; if unavailable, the implementer must use typecheck/build plus documented browser verification rather than install a new framework.
- The implementation should be executed task-by-task with verification after each task, not as an unrelated rewrite.
