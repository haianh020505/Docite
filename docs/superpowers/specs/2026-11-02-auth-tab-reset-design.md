# Auth Form State Reset on Tab & Recovery Navigation Design

## Intent & Why
In `AuthPage.tsx`, all authentication tabs ("Đăng nhập", "Tạo tổ chức mới", "Gia nhập bằng mã mời") and the password recovery flow share the same top-level state variables (`email`, `password`, `tenantName`, `inviteCode`). When a user types into one tab and then switches to another tab or navigates to "Quên mật khẩu", the entered input values persist across tabs.
The user expects every form field (including email and password) to be reset cleanly whenever they switch tabs or navigate between authentication and recovery modes.

## Goals & Non-goals
- **Goals**:
  - Switching between "Đăng nhập", "Tạo tổ chức", and "Gia nhập bằng mã mời" clears all input fields (`email`, `password`, `tenantName`, `inviteCode`, `showPassword`, `showConfirmPassword`, `error`, `invalidFields`).
  - Navigating to "Quên mật khẩu?" resets all fields including `email`.
  - Returning from "Quên mật khẩu?" back to login clears all recovery states and all form inputs.
- **Non-goals**:
  - Refactoring forms into separate isolated child components (unnecessary complexity; violates YAGNI).
  - Altering backend auth APIs.

## Approaches Considered
1. **Centralized Reset Helper in `AuthPage.tsx` (Selected - Ponytail)**:
   - Create a clean helper `resetAuthInputs()` in `AuthPage.tsx` that resets all text inputs, password visibility toggles, and validation states.
   - Invoke `resetAuthInputs()` inside `selectTab(nextTab)`, `enterRecovery()`, and `clearRecovery()`.
2. **Per-tab isolated state objects**:
   - Would require rewriting all handlers and JSX, keeping draft state in memory per tab, which contradicts the requirement to reset on tab change.

## Key Changes
- File: `apps/web/src/pages/AuthPage.tsx`
  - Define `resetAuthInputs()`:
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
  - In `selectTab(nextTab)`: call `clearRecovery()`, `resetAuthInputs()`, `setTab(nextTab)`.
  - In `enterRecovery()`: call `resetAuthInputs()`, `setRecoveryStep("email")`, `setRecoveryNotice(null)`.
  - In `clearRecovery()`: ensure `resetAuthInputs()` is also invoked so returning to login gives a clean state.

