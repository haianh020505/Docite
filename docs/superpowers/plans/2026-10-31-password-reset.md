# Password Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a minimal production-safe email password-reset flow with hashed one-time tokens, SMTP delivery, frontend forgot/reset pages, and refresh-token revocation.

**Architecture:** Add a `PasswordResetToken` database model and migration, a small SMTP sender in the API, and three auth endpoints: request reset, verify token, and consume token. The frontend adds dedicated forgot/reset routes and keeps the existing `/auth` login/register page as the entry point. Reset tokens are generated with `secrets`, stored only as SHA-256 hashes, expire after 30 minutes, and are never returned or logged.

**Tech Stack:** FastAPI, SQLAlchemy 2 async, Alembic, Pydantic Settings, Python standard-library `smtplib`/`email`, React 19, TypeScript, React Router, existing CSS and auth client.

**Spec:** `docs/superpowers/specs/2026-10-31-password-reset-design.md`

## Global Constraints

- Use an SMTP adapter configured by environment variables; do not add a provider SDK.
- Local may use Mailpit/MailHog when configured; production uses a real SMTP provider through the same adapter.
- Reset tokens are stored only as SHA-256 hashes and expire after 30 minutes.
- Do not return or log reset tokens, reset URLs, passwords, database passwords, or `GROQ_API_KEY`.
- Forgot-password responses must not reveal whether an email exists.
- A reset token is single-use, and successful reset revokes all refresh tokens for the user.
- Do not automatically issue an access token after reset; require login again.
- Preserve tenant isolation and existing auth/register/invite contracts.
- Do not add rate limiting in this minimal implementation; document it as a pre-production risk.

## Review Focus

- Unknown email: request must return the same success response as a known email and must not send or expose a token; test in Task 3.
- Expired or already-used token: verify and reset must reject it without changing the password; test in Task 3.
- Concurrent reset consumption: token lookup/consume must be transactionally single-use; test the used-token path and row lock behavior in Task 3.
- SMTP unavailable: API must not expose the token or reset URL; test the sender failure boundary in Task 2 and endpoint behavior in Task 3.
- Reset session invalidation: every existing refresh token must be revoked after a successful reset; test old refresh rejection in Task 3.

---

### Task 1: Password-reset model, settings, and migration

**Files:**
- Create: `apps/api/app/models/password_reset_token.py`
- Modify: `apps/api/app/models/__init__.py`
- Modify: `apps/api/app/db/base.py` if metadata import is required by the current convention
- Modify: `apps/api/app/core/config.py`
- Modify: `apps/api/.env.example`
- Create: `apps/api/app/db/migrations/versions/<revision>_add_password_reset_tokens.py`
- Test: `apps/api/tests/unit/test_config.py` or a focused new unit test if needed

**Interfaces:**
- Produces `PasswordResetToken` with `id`, `user_id`, `token_hash`, `expires_at`, `used_at`, and `created_at`.
- Produces settings names: `frontend_url`, `password_reset_token_minutes` defaulting to `30`, `smtp_host`, `smtp_port`, `smtp_username`, `smtp_password`, `smtp_sender`.

- [ ] **Step 1: Add the failing model/config assertions**
  - Assert the reset lifetime default is 30 minutes.
  - Assert production settings do not require SMTP credentials at import time; missing SMTP is handled by the sender boundary rather than making unrelated API startup fail.

- [ ] **Step 2: Run the focused unit test and verify it fails**

Run from `apps/api/`:

```powershell
pytest tests/unit/test_config.py -q
```

Expected: FAIL because the new settings/model are not present.

- [ ] **Step 3: Implement the model and settings**
  - Follow `RefreshToken` conventions.
  - Use `String(64)` unique `token_hash`, timezone-aware `DateTime`, `ForeignKey("users.id", ondelete="CASCADE")`, and indexes for lookup/expiry.
  - Add only non-secret defaults needed for development; SMTP password remains empty by default.
  - Add non-secret SMTP variable names and reset URL base to `.env.example` without copying real credentials.

- [ ] **Step 4: Create the Alembic migration**
  - Create the table, unique token hash constraint, user foreign key, indexes, and downgrade path.
  - Keep model metadata and migration synchronized.

- [ ] **Step 5: Run focused checks**

```powershell
pytest tests/unit/test_config.py -q
alembic check
```

Expected: tests pass and `alembic check` reports no pending model operations after the migration is applied to the configured development database.

- [ ] **Step 6: Commit**

```powershell
git add apps/api/app/models/password_reset_token.py apps/api/app/models/__init__.py apps/api/app/db/base.py apps/api/app/core/config.py apps/api/.env.example apps/api/app/db/migrations/versions apps/api/tests/unit/test_config.py
git commit -m "feat: add password reset token schema"
```

### Task 2: Minimal SMTP email sender

**Files:**
- Create: `apps/api/app/core/email.py`
- Test: `apps/api/tests/unit/test_email.py`

**Interfaces:**
- Consumes settings from `app.core.config.settings`.
- Produces `send_password_reset_email(recipient: str, reset_url: str) -> None`.

- [ ] **Step 1: Write failing sender tests**
  - Patch `smtplib.SMTP` and assert the sender connects using configured host/port, starts TLS when configured by the implementation, authenticates only when username is configured, and sends a message containing the recipient and reset URL.
  - Assert missing SMTP host raises a safe configuration error without including the token/reset URL in the error text.
  - Assert SMTP exceptions are converted to the project’s safe internal error boundary without logging credential material.

- [ ] **Step 2: Run the focused tests and verify they fail**

```powershell
pytest tests/unit/test_email.py -q
```

Expected: FAIL because the sender module does not exist.

- [ ] **Step 3: Implement `send_password_reset_email`**
  - Use Python standard-library `EmailMessage` and `smtplib`.
  - Build the reset URL only in the caller; the sender receives it as an argument and never logs it.
  - Use configured sender address, recipient, subject and short Vietnamese/neutral instructions.
  - Avoid adding a provider dependency.

- [ ] **Step 4: Run the focused tests**

```powershell
pytest tests/unit/test_email.py -q
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add apps/api/app/core/email.py apps/api/tests/unit/test_email.py
git commit -m "feat: add SMTP password reset sender"
```

### Task 3: Auth endpoints and integration coverage

**Files:**
- Modify: `apps/api/app/api/v1/auth.py`
- Modify: `apps/api/tests/integration/test_auth.py`
- Modify: `apps/api/app/models/refresh_token.py` only if a bulk revoke helper is required by the existing model pattern

**Interfaces:**
- `POST /v1/auth/forgot-password` accepts `{ "email": string }` and returns the same generic success payload for known and unknown emails.
- `GET /v1/auth/reset-password/verify?token=<raw-token>` returns a minimal validity response and no user data.
- `POST /v1/auth/reset-password` accepts `{ "token": string, "password": string }`, returns success without an access token, marks the token used, updates the password hash, and revokes existing refresh tokens.
- Consumes `send_password_reset_email(recipient, reset_url)` from Task 2.

- [ ] **Step 1: Write failing integration tests**
  - `test_forgot_password_does_not_reveal_unknown_email`: compare status and generic body for an unknown and known email; patch the sender and assert only the known active user schedules a send.
  - `test_reset_password_verifies_and_consumes_token`: create a user, request reset, capture the raw token through the patched sender, verify it, reset the password, assert old password fails, new password succeeds, and token reuse fails.
  - `test_reset_password_rejects_expired_token`: insert an expired token hash and assert verify/reset return 400.
  - `test_reset_password_revokes_refresh_tokens`: create/obtain a refresh token before reset and assert refresh returns 401 afterward.
  - `test_smtp_failure_never_exposes_reset_material`: make sender raise and assert the endpoint response contains neither token nor reset URL.

- [ ] **Step 2: Run the focused integration tests and verify they fail**

```powershell
pytest tests/integration/test_auth.py -q
```

Expected: FAIL because the endpoints and token flow do not exist.

- [ ] **Step 3: Implement forgot-password**
  - Normalize email exactly as login does.
  - Return a generic success response for all valid-looking email requests, including unknown/inactive users.
  - For an active user, invalidate prior unused reset tokens, generate a raw token with `secrets.token_urlsafe`, store only `_hash_refresh_token(raw)`, commit, and call the email sender with `settings.frontend_url + "/auth/reset-password?token=" + raw`.
  - Ensure sender failure does not return the token or URL; choose the project’s safe HTTP error behavior without leaking account existence.

- [ ] **Step 4: Implement verify and reset endpoints**
  - Look up by token hash, require unused and `expires_at > now`, and require an active user.
  - Use row locking/transaction boundaries so two reset requests cannot both consume the same token.
  - On success, set `used_at`, update `hashed_password`, revoke all user refresh tokens, commit, and return a generic success payload.
  - Never issue an access token or refresh cookie from reset.

- [ ] **Step 5: Run the focused integration tests**

```powershell
pytest tests/integration/test_auth.py -q
```

Expected: PASS, with only existing dependency deprecation warnings permitted.

- [ ] **Step 6: Run schema verification**

```powershell
alembic check
```

Expected: no new upgrade operations detected.

- [ ] **Step 7: Commit**

```powershell
git add apps/api/app/api/v1/auth.py apps/api/tests/integration/test_auth.py apps/api/app/models/refresh_token.py
git commit -m "feat: add password reset auth endpoints"
```

### Task 4: Frontend forgot/reset routes and auth client

**Files:**
- Create: `apps/web/src/pages/ForgotPasswordPage.tsx`
- Create: `apps/web/src/pages/ResetPasswordPage.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/pages/AuthPage.tsx`
- Modify: `apps/web/src/lib/auth.ts`
- Modify: `apps/web/src/index.css` only for focused form states if required

**Interfaces:**
- `requestPasswordReset(email: string): Promise<void>` calls `POST /v1/auth/forgot-password`.
- `verifyPasswordReset(token: string): Promise<boolean>` calls the verify endpoint.
- `resetPassword(token: string, password: string): Promise<void>` calls the reset endpoint.
- Routes are `/auth/forgot-password` and `/auth/reset-password?token=...`.

- [ ] **Step 1: Add auth-client tests or the smallest available frontend assertion**
  - Pin request methods, paths, JSON field names, and that reset responses do not become a session.
  - If the repository has no frontend test harness, use TypeScript/build as the implementation gate and keep the functions small enough for direct review.

- [ ] **Step 2: Implement the three auth-client functions**
  - Reuse existing `request`/`ApiError` behavior.
  - Do not set `accessToken` or `session` in forgot/reset functions.
  - Preserve `credentials: "include"` behavior from the shared request helper.

- [ ] **Step 3: Add the forgot-password page**
  - Add a visible email label, autocomplete, loading state, and generic success message.
  - Link back to `/auth`.
  - Never display whether the account exists.

- [ ] **Step 4: Add the reset-password page**
  - Read `token` from `useSearchParams`.
  - Verify on mount, show invalid/expired state, and only show the password form for a valid token.
  - Validate minimum length using existing `LIMITS`, require matching confirmation, show errors near the form, and redirect to `/auth` after success.
  - Do not persist the token outside the URL/current component state.

- [ ] **Step 5: Link and register routes**
  - Add “Quên mật khẩu?” to the login tab in `AuthPage.tsx`.
  - Register both routes in `App.tsx` without changing existing app-shell routes.
  - Keep Vietnamese strings and existing auth visual language.

- [ ] **Step 6: Run frontend checks**

Run from `apps/web/`:

```powershell
npm run lint
npx tsc --noEmit -p tsconfig.app.json
npm run build
```

Expected: all pass.

- [ ] **Step 7: Commit**

```powershell
git add apps/web/src/pages/ForgotPasswordPage.tsx apps/web/src/pages/ResetPasswordPage.tsx apps/web/src/App.tsx apps/web/src/pages/AuthPage.tsx apps/web/src/lib/auth.ts apps/web/src/index.css
git commit -m "feat: add forgot password screens"
```

### Task 5: End-to-end verification and documentation

**Files:**
- Modify: `docs/api-contract.md` with the three auth endpoints and generic response behavior.
- Modify: `docs/tenancy-and-privacy.md` only if the reset-token/session invalidation rule belongs there.
- Modify: `apps/api/.env.example` if Task 1 did not finish all SMTP documentation.

- [ ] **Step 1: Run backend verification**

From `apps/api/`:

```powershell
pytest tests/ -v
ruff check .
ruff format --check .
alembic check
```

Expected: all relevant tests pass, Ruff is clean, formatting is clean, and schema metadata matches migrations.

- [ ] **Step 2: Run frontend verification**

From `apps/web/`:

```powershell
npm run lint
npx tsc --noEmit -p tsconfig.app.json
npm run build
```

Expected: all pass.

- [ ] **Step 3: Perform a manual local SMTP check when configured**
  - Configure a disposable local SMTP test server or approved SMTP account through environment variables without printing secrets.
  - Request reset for a test account, open the received link, reset the password, and confirm old refresh cookies no longer refresh.
  - If SMTP is not configured, report that email delivery was not manually verified; do not bypass the design by exposing a reset URL.

- [ ] **Step 4: Update API contract and unresolved-risk notes**
  - Document the generic forgot-password response, token expiry, one-time use, no auto-login, and refresh revocation.
  - Document that rate limiting remains required before production rollout.
  - Do not include credentials, reset tokens, or real reset URLs.

- [ ] **Step 5: Commit**

```powershell
git add docs/api-contract.md docs/tenancy-and-privacy.md apps/api/.env.example
git commit -m "docs: document password reset contract"
```

## Self-review checklist

- Spec coverage: database, SMTP adapter, backend endpoints, frontend routes, security constraints, tests, migration checks, and production/local SMTP limitation are all mapped to tasks.
- Interface consistency: model/settings are created before sender; sender signature is consumed by auth endpoints; auth-client functions are consumed by the new pages; routes are registered after pages exist.
- Minimality: no provider SDK, no new queue, no local token exposure, no unrelated auth rewrite.
- Security: generic responses, hashed token storage, single-use transaction, no automatic login, refresh revocation, and no sensitive logging are explicit.
