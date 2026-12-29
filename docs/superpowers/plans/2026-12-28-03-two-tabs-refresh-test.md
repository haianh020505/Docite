# 03: Two-Tab Refresh Test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Chỉ thêm hai test trình duyệt. Một test mở hai tab cùng lúc và chứng minh chúng không làm mới phiên chồng lên nhau. Test kia chứng minh trình duyệt không có Web Locks vẫn vào được.

**Goal:** CI fails if two tabs can refresh the session at the same moment, which the server would treat as a stolen token.

**Architecture:** Two Playwright tests in `auth.spec.ts` with the existing `mockApi`. Two pages of one browser context share Web Locks as real tabs do. The fake refresh takes 300 ms and counts how many run at once.

**Tech Stack:** Playwright, Chromium.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `test/two-tabs-refresh` from `origin/main`. No change under `apps/web/src/`.
- No server grace period (`docs/DECISIONS.md`, "Refresh concurrency").

## Review Focus

1. Two tabs opened together → `two tabs never refresh at the same time`.
2. A browser without `navigator.locks` → `the session is restored without Web Locks`. There, two tabs can still collide; that is the accepted limit in `DECISIONS.md`.

## Evidence

Tried on 2026-12-28: both pass three times in a row. With the lock removed, the first one fails with 2 refreshes at once instead of 1.

### Task 1: The tests

**Files:** Modify `apps/web/e2e/auth.spec.ts` (add at the end)

- [ ] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/03-two-tabs.patch"`
- [ ] **Step 2: Run** from `apps/web/`: `npx playwright test e2e/auth.spec.ts -g "two tabs|without Web Locks" --repeat-each=3`. Expected: 6 passed.
- [ ] **Step 3: Prove that it can fail.** In `src/lib/auth.ts` set `locks` to `undefined as unknown as LockManager | undefined`. Expected: the first test fails, `Expected: 1, Received: 2`. Undo it.
- [ ] **Step 4:** Run `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json` and `npm run test:e2e`. Expected: all pass, 195 browser tests.
- [ ] **Step 5: Commit** `test: two tabs do not refresh together`

**Done when:** the PR's CI is green.
