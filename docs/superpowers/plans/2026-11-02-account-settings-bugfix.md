# Account Settings and Password OTP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đồng bộ tên hiển thị tức thì và thêm OTP email an toàn vào luồng đổi mật khẩu đã đăng nhập.

**Architecture:** Giữ auth state module-level ở frontend và phát event sau profile update để `AppShell` đồng bộ bản sao state. Backend tái sử dụng `PasswordResetToken`, OTP generation/hash/expiry/attempt-limit và email service hiện có, nhưng authenticated flow luôn ràng buộc token với user trong JWT; chỉ bước hoàn tất OTP mới hash password và revoke refresh tokens.

**Tech Stack:** React 19, TypeScript, Vite, FastAPI, SQLAlchemy async, PostgreSQL, pwdlib Argon2, pytest.

**Spec:** `docs/superpowers/specs/2026-11-02-account-settings-bugfix-design.md`

## Global Constraints

- Không thêm dependency hoặc bảng database mới; ưu tiên endpoint/helper hiện có và chỉ thêm API surface tối thiểu cần cho bước OTP.
- OTP development/local là `123456`; môi trường khác dùng OTP 6 số ngẫu nhiên.
- Tenant identity server-derived; authenticated token lookup phải dùng user từ JWT, không dùng email/tenant do client chọn.
- Không lưu hoặc log plaintext password, OTP, password hash, cookie hay secret.
- Password mới chỉ hash/commit sau OTP hợp lệ; đổi thành công phải revoke refresh tokens và redirect `/auth`.
- User-visible strings tiếp tục bằng tiếng Việt.
- Chỉ desktop/browser verification trong phạm vi này.

## Review Focus

- Profile save phải cập nhật header ngay khi vẫn ở `/app/settings`; kiểm tra browser sau Task 1.
- Profile request lỗi không được phát event hoặc làm mất session; kiểm tra frontend error path.
- Current password sai phải bị từ chối trước khi tạo token hoặc gửi OTP; test trong Task 2.
- OTP đúng user mới hoàn tất được; OTP của user khác, OTP sai, hết hạn và quá số lần thử đều bị từ chối; test trong Task 2.
- Password mới chỉ được commit sau OTP đúng, password cũ bị từ chối, password mới đăng nhập được và refresh tokens bị revoke; test trong Task 2.

---

### Task 1: Đồng bộ session sau khi lưu profile

**Files:**
- Modify: `apps/web/src/lib/auth.ts` — export event name and dispatch after successful `updateProfile`.
- Modify: `apps/web/src/components/AppShell.tsx` — subscribe/unsubscribe and reload session state.
- Test/verification: frontend package checks and desktop browser walkthrough.

**Interfaces:**
- Consumes: `getSession(): Session | null`, `updateProfile(displayName: string | null): Promise<Session>`.
- Produces: `AUTH_SESSION_CHANGED_EVENT` string constant and a window event with no payload; listeners call `getSession()`.

- [ ] **Step 1: Add the session event contract**

  In `apps/web/src/lib/auth.ts`, export one event-name constant. After `updateProfile` assigns the returned session to the module-level variable, dispatch `new Event(AUTH_SESSION_CHANGED_EVENT)` when `window` exists. Do not dispatch if the API request throws.

- [ ] **Step 2: Subscribe `AppShell`**

  In `apps/web/src/components/AppShell.tsx`, add a stable `useEffect` handler that calls `setSession(getSession())`, registers it with `window` using the shared constant, and removes it in cleanup. Preserve the existing restore-session effect and navigation behavior.

- [ ] **Step 3: Run frontend checks**

  From `apps/web/`, run `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, and `npm run build`. Expected: all exit 0.

- [ ] **Step 4: Verify the visible behavior**

  In the desktop browser, save a valid display name while staying on Settings and confirm the header/account menu changes before navigation or reload. Submit invalid profile input and confirm the prior session/header remains.

### Task 2: Implement authenticated change-password OTP

**Files:**
- Modify: `apps/api/app/api/v1/auth.py` — extract/reuse OTP issue/verification behavior and add authenticated request/complete operations with user binding.
- Modify: `apps/web/src/lib/auth.ts` — expose the two-step change-password API contract.
- Modify: `apps/web/src/pages/SettingsPage.tsx` — add OTP step and completion state.
- Test: `apps/api/tests/integration/test_auth.py` — authenticated OTP request, verification and persistence/revocation cases.

**Interfaces:**
- Backend produces `POST /v1/auth/change-password/request-otp` accepting `current_password`, `new_password`, `confirm_password` and returning a generic message; it must verify current/matching passwords before creating a token.
- Backend produces `POST /v1/auth/change-password/verify` accepting `otp`, using the authenticated JWT to select and lock the latest unexpired unused token, then returning a short-lived `recovery_proof` only after valid OTP.
- Existing `POST /v1/auth/reset-password` may be reused only if completion additionally proves the recovery token belongs to the authenticated user; otherwise add `POST /v1/auth/change-password/complete` accepting `recovery_proof` and `new_password` and binding proof lookup to the JWT user.
- Frontend `requestChangePasswordOtp(currentPassword, newPassword, confirmPassword): Promise<void>` starts the flow without clearing session; `completeChangePassword(recoveryProof, newPassword): Promise<void>` completes it and clears access/session only after a successful response.

- [ ] **Step 1: Add failing integration tests for the authenticated boundary**

  Extend `apps/api/tests/integration/test_auth.py` with tests that:
  - request OTP with the correct current password and matching new passwords, then use development OTP `123456` to obtain a proof;
  - reject a wrong current password without creating a usable new OTP;
  - reject wrong OTP and a proof/token belonging to another user;
  - accept the correct OTP, commit the new password, reject the old login, accept the new login, and revoke existing refresh tokens;
  - reject completion before OTP verification and reuse of an already-consumed proof.

  Assert responses and database state without printing credentials, OTPs, hashes, or cookies.

- [ ] **Step 2: Run the focused tests to establish failure**

  From `apps/api/`, run `\.venv\Scripts\python.exe -m pytest tests/integration/test_auth.py -k "change_password" -v`. Expected: the new authenticated OTP tests fail because the new contract is not implemented; existing validation tests must remain meaningful.

- [ ] **Step 3: Implement backend OTP initiation**

  In `apps/api/app/api/v1/auth.py`, add the smallest authenticated request endpoint. It must call `_authenticated_user`, validate all three password fields, verify the current hash and matching new values, invalidate prior unused tokens for that user, generate the existing development/random OTP, insert a `PasswordResetToken` for that user with the configured expiry, commit, and call `send_password_reset_email` without exposing the OTP in the response. Preserve generic email/error behavior used by public reset flow.

- [ ] **Step 4: Implement backend OTP verification and user-bound completion**

  Add an authenticated verify endpoint that selects the latest active `PasswordResetToken` by `current_user`'s user ID, locks it, applies the existing expiry/failed-attempt rules, and creates a recovery proof only for a correct OTP. Add or adapt completion so its proof lookup is joined to the authenticated user ID; only then lock the user, hash the submitted new password, mark the proof used, revoke active refresh tokens, and commit. Do not accept an email or client tenant selector for either operation.

- [ ] **Step 5: Add backend API tests for local OTP and boundaries**

  Run `\.venv\Scripts\python.exe -m pytest tests/integration/test_auth.py -k "change_password" -v`. Expected: all new and existing change-password tests pass. Also run `\.venv\Scripts\python.exe -m ruff check app/api/v1/auth.py tests/integration/test_auth.py` and `\.venv\Scripts\python.exe -m ruff format --check app/api/v1/auth.py tests/integration/test_auth.py`.

- [ ] **Step 6: Implement frontend API helpers**

  In `apps/web/src/lib/auth.ts`, add helpers matching the backend request/verify/complete contract. Request and verify must preserve the current session. The completion helper must clear `accessToken` and `session` only after the API call succeeds, matching current post-change behavior.

- [ ] **Step 7: Add the OTP step to Settings**

  In `apps/web/src/pages/SettingsPage.tsx`, keep the existing password fields and local validation. Before OTP exists, submit the request helper and switch to an OTP input state; after verification, submit completion and navigate to `/auth`. Render a six-digit numeric OTP input, a clear Vietnamese status/error, disabled/loading states, and a way to request again that does not clear the session. Do not render or log password/OTP values outside controlled input state.

- [ ] **Step 8: Run frontend checks**

  From `apps/web/`, run `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, and `npm run build`. Expected: all exit 0.

### Task 3: Final integrated verification

**Files:**
- Review the touched files and the two design/plan documents; no unrelated files.

- [ ] **Step 1: Re-run focused API and frontend checks**

  Run the commands from Tasks 1 and 2 using the available project environments. Record actual pass/fail/ unavailable results.

- [ ] **Step 2: Verify desktop flows end to end**

  Confirm profile save updates the header immediately. In development, request change-password OTP, enter `123456`, confirm redirect to `/auth`, log in with the new password, and confirm old credentials fail. Do not record credentials in output.

- [ ] **Step 3: Review scope and security**

  Confirm all authenticated token queries are user-bound, no plaintext secret was added to code/logs/tests/reports, no tenant boundary changed, and no commit/push is performed.

- [ ] **Step 4: Report actual results and remaining risks**

  Distinguish automated checks, skipped checks, and environment-dependent browser verification. Mention SMTP/database URL mismatch risk if it remains.
