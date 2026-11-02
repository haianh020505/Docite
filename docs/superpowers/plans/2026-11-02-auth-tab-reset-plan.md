# Auth Form State Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reset all form input fields, password visibility toggles, and validation states whenever the user switches between authentication tabs or navigates into/out of the password recovery view.

**Architecture:** Add a centralized `resetAuthInputs()` helper function within `AuthPage.tsx` that sets `email`, `password`, `tenantName`, `inviteCode`, `showPassword`, `showConfirmPassword`, `error`, and `invalidFields` back to their initial empty values. Invoke this helper inside `selectTab()`, `enterRecovery()`, and `clearRecovery()`.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React

**Spec:** `docs/superpowers/specs/2026-11-02-auth-tab-reset-design.md`

## Global Constraints
- Minimal effective diff (YAGNI): modify only `apps/web/src/pages/AuthPage.tsx`.
- Do not alter API authentication contracts or response handlers.
- Maintain existing password recovery step transitions.

## Review Focus
- Switching between "Đăng nhập", "Tạo tổ chức", and "Mã mời" tabs clears email, password, tenant name, and invite code.
- Clicking "Quên mật khẩu?" clears the email field so the recovery form starts with a clean input.
- Clicking "Quay lại đăng nhập" from the recovery flow returns to the login tab with cleared inputs.
- Password visibility toggles (`showPassword`, `showConfirmPassword`) reset to hidden (`false`) when changing tabs.

---

### Task 1: Add Form Reset on Tab Switch and Recovery in AuthPage

**Files:**
- Modify: `apps/web/src/pages/AuthPage.tsx:75-95, 218-225`

**Interfaces:**
- Consumes:
  - React state setters (`setEmail`, `setPassword`, `setTenantName`, `setInviteCode`, `setShowPassword`, `setShowConfirmPassword`, `setError`, `setInvalidFields`)
- Produces:
  - Cleaned input states upon tab transition.

- [x] **Step 1: Define `resetAuthInputs` in `AuthPage.tsx`**

```typescript
function resetAuthInputs() {
  setEmail("");
  setPassword("");
  setTenantName("");
  setInviteCode("");
  setShowPassword(false);
  setShowConfirmPassword(false);
  setError(null);
  setInvalidFields([]);
}
```

- [x] **Step 2: Update `selectTab`, `enterRecovery`, and `clearRecovery` to invoke `resetAuthInputs`**

In `selectTab(nextTab: Tab)`:
```typescript
function selectTab(nextTab: Tab) {
  clearRecovery();
  resetAuthInputs();
  setTab(nextTab);
}
```

In `enterRecovery()`:
```typescript
function enterRecovery() {
  resetAuthInputs();
  setRecoveryStep("email");
  setRecoveryNotice(null);
}
```

In `clearRecovery()`:
```typescript
function clearRecovery() {
  resetAuthInputs();
  setRecoveryStep(null);
  setOtp(Array(6).fill(""));
  setRecoveryProof("");
  setConfirmation("");
  setRecoveryNotice(null);
  setResendAt(0);
  setCooldown(0);
}
```

- [x] **Step 3: Verify TypeScript build and linting**

Run: `npm --prefix apps/web run build`
Expected: PASS (Exit code 0, 0 type errors)

Run: `npm --prefix apps/web run lint`
Expected: PASS (Exit code 0, 0 lint errors)

- [x] **Step 4: Commit changes**

```bash
git add apps/web/src/pages/AuthPage.tsx
git commit -m "fix(auth): reset form fields on tab switch and recovery navigation"
```
