# Auth Flow OTP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Docite's reset-link flow with a secure email-OTP recovery flow embedded in the existing `/auth` card, while preserving login, organization registration, invite registration, tenant isolation, and refresh-session behavior.

**Architecture:** Keep `/auth` as the only visible authentication shell. `AuthPage` owns a small recovery state machine (`email → otp → password → login notice`) and calls three API helpers. Reuse `password_reset_tokens` as the single recovery record per user: store only the OTP hash initially, then store a short-lived recovery-proof hash after successful OTP verification; reset consumes that proof and revokes all active refresh tokens. Legacy recovery URLs redirect to `/auth?recovery=1` and do not render a second recovery UI.

**Tech Stack:** React 19, TypeScript, React Router, existing CSS; FastAPI, SQLAlchemy async, Alembic, PostgreSQL, Python `secrets`/`hashlib`, standard-library SMTP, pytest/httpx.

**Spec:** `docs/superpowers/specs/2026-10-31-auth-flow-design.md`

## Global Constraints

- Keep the existing auth shell: gradient background, left introduction, logo, card position, card style and three normal tabs.
- Recovery replaces only the tab/form content inside the existing card; it must never navigate to the landing page.
- OTP is exactly six digits, expires after 10 minutes, can be resent after 60 seconds, and is disabled after 5 failed attempts.
- Store only hashes of OTP and recovery proof; never return or log OTPs, proofs, reset URLs, passwords, `.env`, database passwords or `GROQ_API_KEY`.
- Responses for known and unknown emails must be indistinguishable; SMTP failure must preserve that privacy contract.
- A new allowed OTP request invalidates older active OTPs for that user; requests inside the 60-second cooldown do not issue another code.
- OTP failed-attempt increments must be atomic/row-locked so concurrent requests cannot exceed the five-attempt limit.
- Recovery proof is short-lived, one-time, bound to the verified user/recovery row, and is accepted only by the reset endpoint.
- Successful reset hashes the new password, consumes the proof, revokes every non-revoked refresh token for the user, and does not auto-login.
- Tenant identity and role remain server-derived; no frontend tenant selector is introduced.
- Do not add a frontend test framework for this feature; use existing project checks and desktop browser verification.
- Do not change app screens outside authentication or introduce OAuth, passkeys, MFA, provider SDKs, rate-limiting infrastructure, Docker, Redis or a task queue.
- Do not run destructive database migration commands against the normal development database.

## Review Focus

- A known email and an unknown email must receive the same HTTP response even when SMTP delivery fails; test both paths in `test_auth.py`.
- Concurrent wrong OTP submissions must not allow a sixth effective attempt; test the row-lock/counter boundary in integration coverage where the configured database permits it.
- Resend during the 60-second cooldown must not invalidate the usable existing code, while resend after cooldown must invalidate it; test both outcomes in `test_auth.py`.
- Refreshing/back-navigating between recovery steps must not expose proof material or create a second recovery UI; verify legacy routes and `/auth?recovery=1` in the desktop browser check.
- Six OTP fields must remain keyboard/paste accessible and fit the card without overflow; verify typing, backspace, paste, invalid characters and desktop layout in the browser check.

---

### Task 1: Define the OTP/recovery persistence contract and settings

**Files:**
- Modify: `apps/api/app/models/password_reset_token.py:11-31`
- Modify: `apps/api/app/core/config.py:29-37`
- Modify: `apps/api/.env.example:13-18`
- Create: `apps/api/app/db/migrations/versions/20261031_0004_password_reset_otp.py`
- Test: `apps/api/tests/unit/test_config.py`
- Test: `apps/api/tests/integration/test_auth.py`

**Interfaces:**
- Produces `PasswordResetToken` fields: `otp_hash: str`, `expires_at`, `failed_attempts: int`, `created_at`, `used_at`, `recovery_proof_hash: str | None`, `recovery_proof_expires_at`, and `recovery_proof_used_at`.
- Produces settings: `password_reset_otp_minutes = 10`, `password_reset_resend_cooldown_seconds = 60`, and `password_reset_max_attempts = 5`.
- The migration must preserve existing deployed reset-token rows safely: rename `token_hash` to `otp_hash`, add non-null `failed_attempts` with default 0, and add nullable proof columns; do not print or migrate plaintext material.

- [ ] **Step 1: Write failing tests for the settings defaults and persistence fields.** Assert the three defaults are exactly 10, 60 and 5, and construct a `PasswordResetToken` with an OTP hash, failed-attempt count and proof fields.
- [ ] **Step 2: Run the focused tests to verify they fail for the missing settings/fields.**

Run from `apps/api/`: `pytest tests/unit/test_config.py tests/integration/test_auth.py -k "otp or password_reset" -v`

Expected: FAIL because the OTP settings/fields and new lifecycle behavior do not exist yet.
- [ ] **Step 3: Implement the model/settings/migration contract.** Keep the existing model name and table; use `String(64)` for both hashes, timezone-aware timestamps, `Integer` for `failed_attempts`, and server/default zero for the counter. Add settings validation that all three recovery values are positive and expose matching `.env.example` names.
- [ ] **Step 4: Run model/config checks and migration validation.**

Run from `apps/api/`: `pytest tests/unit/test_config.py -v`, `alembic check`

Expected: PASS; `alembic check` reports no pending model/migration mismatch. Do not run `alembic upgrade` against the normal development database.
- [ ] **Step 5: Commit the persistence contract.**

```text
git add apps/api/app/models/password_reset_token.py apps/api/app/core/config.py apps/api/.env.example apps/api/app/db/migrations/versions/20261031_0004_password_reset_otp.py apps/api/tests/unit/test_config.py
git commit -m "feat: define password recovery otp persistence"
```

### Task 2: Replace reset-link endpoints with OTP lifecycle and SMTP delivery

**Files:**
- Modify: `apps/api/app/api/v1/auth.py:149-218`
- Modify: `apps/api/app/core/email.py:1-30`
- Modify: `apps/api/tests/unit/test_email.py:1-40`
- Modify: `apps/api/tests/integration/test_auth.py:170-298`

**Interfaces:**
- `send_password_reset_email(recipient: str, otp: str) -> None` sends the six-digit OTP and its 10-minute validity; it never logs the OTP and raises a generic `RuntimeError` on missing/broken SMTP.
- `POST /v1/auth/forgot-password` accepts `{email}` and always returns the existing generic message. For an active known user, it creates an OTP only when no active OTP was created in the last 60 seconds, invalidates older active rows, commits the hash, then attempts SMTP delivery under `suppress(RuntimeError)`.
- `POST /v1/auth/forgot-password/verify` accepts `{email, otp}` and returns `{recovery_proof: string}` only on success. It locks the relevant active row, validates active user, expiry, unused state and attempt limit, atomically increments failed attempts on mismatch, and on success stores only the proof hash plus its short expiry.
- `POST /v1/auth/reset-password` accepts `{recovery_proof, password}` and returns the existing Vietnamese success message. It locks the proof row, validates proof/user/expiry/unused state, updates the password, marks proof used, revokes all active refresh tokens, and commits.
- Remove the reset-link `GET /reset-password/verify` endpoint and do not accept `{token}` at the reset endpoint.

- [ ] **Step 1: Rewrite integration tests first for generic OTP request, email capture, hash-only storage, cooldown and invalidation.** Add assertions that known/unknown responses match, the captured email receives a six-digit value without it appearing in the API response, database stores only its SHA-256 hash, a second request inside 60 seconds keeps the first code valid, and a request after cooldown invalidates the first code.
- [ ] **Step 2: Run the rewritten OTP-request tests to verify they fail against the reset-link implementation.**

Run from `apps/api/`: `pytest tests/integration/test_auth.py -k "forgot_password" -v`

Expected: FAIL because the adapter still receives a reset URL and the database/endpoint semantics are still token-link based.
- [ ] **Step 3: Rewrite email unit tests to call `send_password_reset_email(recipient, otp)` and assert subject/recipient/OTP body, SMTP host/port/STARTTLS/auth behavior, and that missing configuration errors do not contain the OTP.**
- [ ] **Step 4: Run the email tests to verify the new signature/content tests fail.**

Run from `apps/api/`: `pytest tests/unit/test_email.py -v`

Expected: FAIL because the adapter still formats a reset URL.
- [ ] **Step 5: Implement the minimal SMTP adapter change.** Preserve standard-library SMTP, timeout 10, STARTTLS and optional authentication; change only message content/signature to an OTP and use the configured OTP lifetime in the Vietnamese body.
- [ ] **Step 6: Implement OTP generation and endpoint lifecycle in `auth.py`.** Generate exactly six digits with `secrets.randbelow`, hash with the existing SHA-256 helper, use row locks for invalidation/verification, keep the generic response on all forgot-password paths, and return only the raw recovery proof from successful verification. Use the same database transaction for counter/proof state transitions and refresh-token revocation.
- [ ] **Step 7: Add and run focused tests for wrong OTP, five-attempt lockout, expiry, proof one-time use, reset/session revocation, old-password rejection/new-password acceptance, and SMTP failure privacy.**

Run from `apps/api/`: `pytest tests/unit/test_email.py tests/integration/test_auth.py -k "forgot_password or otp or reset_password" -v`

Expected: PASS with no OTP/proof/reset material printed by the tests.
- [ ] **Step 8: Run API lint and the complete API suite.**

Run from `apps/api/`: `ruff check .`, `pytest tests/ -v`

Expected: PASS; existing login/register/invite/refresh tests remain green.
- [ ] **Step 9: Commit the backend OTP lifecycle.**

```text
git add apps/api/app/api/v1/auth.py apps/api/app/core/email.py apps/api/tests/unit/test_email.py apps/api/tests/integration/test_auth.py
git commit -m "feat: replace reset links with email otp recovery"
```

### Task 3: Add frontend API helpers and in-card recovery state machine

**Files:**
- Modify: `apps/web/src/lib/auth.ts:97-118`
- Modify: `apps/web/src/pages/AuthPage.tsx:1-190`
- Modify: `apps/web/src/pages/ForgotPasswordPage.tsx:1-89`
- Modify: `apps/web/src/pages/ResetPasswordPage.tsx:1-89`
- Modify: `apps/web/src/App.tsx:1-22`
- Test/verification: `apps/web/src/pages/AuthPage.tsx`, `apps/web/src/lib/auth.ts` through lint/typecheck/build and desktop browser

**Interfaces:**
- `requestPasswordReset(email: string): Promise<void>` remains the generic OTP-request helper for minimal caller churn.
- Add `verifyPasswordResetOtp(email: string, otp: string): Promise<string>` returning the opaque recovery proof, and change `resetPassword(recoveryProof: string, password: string): Promise<void>` to send `{recovery_proof, password}`.
- `AuthPage` uses `recoveryStep: "email" | "otp" | "password" | null`, `recoveryEmail`, six-character `otpDigits`, `recoveryProof`, `resendAvailableAt`, `recoveryError`, and `recoveryNotice`; proof exists only in React memory and is cleared on back/reset/success.

- [ ] **Step 1: Change the frontend helper contract and add browser-facing interaction checks before implementation.** The checks must cover `/auth?recovery=1`, clicking the login forgot link, returning to login, six inputs, focus advance/backspace/paste/numeric filtering, request/verify/reset payloads, cooldown text, and success notice. Use the existing desktop browser verification approach; do not add a test package.
- [ ] **Step 2: Run `npm run lint` and `npx tsc --noEmit -p tsconfig.app.json` to establish the expected failures from the changed helper contract/state requirements.**
- [ ] **Step 3: Implement the helper contract in `apps/web/src/lib/auth.ts`.** Keep `request`/credentials/session behavior unchanged, remove reset-link verification helper, add the OTP verify helper, and send the recovery-proof field exactly as defined by the backend.
- [ ] **Step 4: Implement recovery entry/exit in `AuthPage`.** The forgot link must use `/auth?recovery=1` (or equivalent in-card state), query initialization must enter email step without replacing the shell, and “Quay lại đăng nhập” must clear recovery state, errors, digits and proof while restoring the three tabs.
- [ ] **Step 5: Implement the email step.** Reuse the existing field/button/error conventions, call the generic request helper, preserve the entered email on network/API errors, initialize a 60-second client cooldown after a successful request and move to OTP without exposing account existence.
- [ ] **Step 6: Implement the OTP step with exactly six controlled inputs.** Accept only digits, advance focus after each digit, move backward on backspace, distribute a six-digit paste, prevent duplicate submit while loading, show expiry/attempt-limit errors, and expose resend only after the cooldown. Resend calls the same request helper with the preserved email, clears digits and resets the local timer.
- [ ] **Step 7: Implement the new-password step and success transition.** Validate `LIMITS.minPasswordLength` and confirmation, submit the opaque proof, clear all recovery state on success, return to the login tab in the same card and show “Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại.” without auto-login.
- [ ] **Step 8: Make old recovery pages compatibility redirects only.** `ForgotPasswordPage` and `ResetPasswordPage` should render `<Navigate to="/auth?recovery=1" replace />`; remove link-token UI and imports. Keep the routes in `App.tsx` so bookmarks do not fall through to landing.
- [ ] **Step 9: Run frontend verification.**

Run from `apps/web/`: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build`

Expected: PASS with no TypeScript or ESLint errors and a successful Vite production build.
- [ ] **Step 10: Commit the frontend flow.**

```text
git add apps/web/src/lib/auth.ts apps/web/src/pages/AuthPage.tsx apps/web/src/pages/ForgotPasswordPage.tsx apps/web/src/pages/ResetPasswordPage.tsx apps/web/src/App.tsx
git commit -m "feat: add in-card otp password recovery"
```

### Task 4: Repair auth-card sizing and OTP accessibility styling

**Files:**
- Modify: `apps/web/src/index.css:2335-2470`
- Verification: desktop browser at `/auth` and `/auth?recovery=1`

**Interfaces:**
- Preserve current auth design tokens and visual language.
- Ensure `.docite-auth__layout` grid children and `.docite-auth__card` can shrink correctly with `min-width: 0`; recovery content remains inside the same card.
- Add only the styles needed for `.auth-otp`, `.auth-otp__input`, recovery links/status and error/helper text; OTP fields must be keyboard-visible and not overflow the card.

- [ ] **Step 1: Add a desktop browser regression check against the current broken recovery layout.** At a desktop viewport, record that recovery content is inside the two-column shell and identify any card/input overflow before the CSS change.
- [ ] **Step 2: Apply the smallest CSS fix.** Add `min-width: 0` to the relevant grid/card children, retain full-width inputs/buttons, use a six-column OTP grid/flex layout with consistent gap and `min-width: 0`, preserve visible focus rings, allow normal text wrapping, and add reduced-motion-safe styles without changing the gradient or card placement.
- [ ] **Step 3: Verify desktop behavior.** Confirm normal three-tab auth and all three recovery steps at a desktop viewport; verify no horizontal scroll, no overlap, stable card width, visible labels/errors, keyboard focus and six-box paste behavior.
- [ ] **Step 4: Run frontend checks again.**

Run from `apps/web/`: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build`

Expected: PASS.
- [ ] **Step 5: Commit the layout/accessibility fix.**

```text
git add apps/web/src/index.css
git commit -m "fix: stabilize auth recovery card layout"
```

### Task 5: Full contract verification and documentation evidence

**Files:**
- Modify: `docs/reports/<current-week-auth-report>.md` if the planned work item has an existing report; otherwise create the matching short report under `docs/reports/`.
- Test/verification: API, frontend and desktop browser checks

**Interfaces:**
- No new product interface; this task proves Tasks 1–4 together and records actual evidence, measured results and unresolved risks.

- [ ] **Step 1: Run the full API verification.**

Run from `apps/api/`: `ruff check .`, `ruff format --check .`, `pytest tests/ -v`, `alembic check`

Expected: all checks pass; integration tests use the configured PostgreSQL database and clean up tenant data.
- [ ] **Step 2: Run the full frontend verification.**

Run from `apps/web/`: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build`

Expected: all checks pass.
- [ ] **Step 3: Run the desktop browser walkthrough.** Verify login, register tab, invite tab, forgot link, email request, OTP six-box interactions, resend cooldown, invalid/expired code error paths, password reset success and return-to-login notice. Verify old `/auth/forgot-password` and `/auth/reset-password?token=...` URLs redirect into the auth shell rather than landing.
- [ ] **Step 4: Review output for secret leakage.** Confirm command output, logs and report contain no `.env` contents, database password, `GROQ_API_KEY`, OTP, recovery proof, reset URL or password.
- [ ] **Step 5: Update the short report with objectives, changed files, test commands/results, browser evidence, measured behavior and unresolved rate-limiting risk.**
- [ ] **Step 6: Commit the evidence report.**

```text
git add docs/reports
git commit -m "docs: record otp auth flow verification"
```

## Completion Checklist

- [ ] Migration and model are synchronized; `alembic check` passes.
- [ ] Generic privacy response is preserved for known/unknown emails and SMTP failure.
- [ ] OTP hash-only persistence, expiry, cooldown, invalidation and five-attempt limit are tested.
- [ ] Recovery proof is opaque, short-lived and one-time; reset revokes all refresh sessions.
- [ ] Login/register/invite behavior remains green.
- [ ] `/auth` remains the only recovery UI; legacy routes redirect into it.
- [ ] Six OTP boxes support keyboard, paste, backspace and numeric-only input.
- [ ] Desktop auth card no longer narrows, overlaps or horizontally overflows.
- [ ] API and frontend verification commands pass, and no secrets appear in output or reports.
