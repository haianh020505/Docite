# Account Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared desktop-only `/app/settings` page where admins and members can update their display name and change their password securely.

**Architecture:** Add nullable `users.display_name`, authenticated profile/password endpoints under the existing auth router, and reuse current hashing and refresh-token revocation. Extend the frontend session/auth client, account menu, route, and settings page without new dependencies.

**Tech Stack:** FastAPI, SQLAlchemy 2 async, Alembic, PostgreSQL, React 19, TypeScript, React Router, Tailwind CSS 4, existing Lucide icons and CSS tokens.

**Spec:** `docs/superpowers/specs/2026-11-01-account-settings-desktop-design.md`

## Global Constraints

- Vietnamese user-visible strings.
- Desktop-only; no mobile design or verification.
- Email remains read-only login identity.
- Tenant identity comes only from the verified JWT.
- Preserve Argon2 hashing and refresh-token revocation.
- No `account_settings` table or new dependency.
- Do not require display name during registration.
- Do not modify reference-only directories.
- Do not commit or push unless explicitly requested.

## Review Focus

- JWT subject resolving to a missing/inactive user must fail safely.
- Profile updates must remain bound to the authenticated user.
- Wrong current password and confirmation mismatch must not mutate credentials.
- Successful password changes revoke every active refresh token.
- Profile success updates the in-memory session/header immediately.
- Empty, whitespace-only, and overlong display names have deterministic validation.
- Account menu remains keyboard accessible with visible focus, Escape close, and focus restoration.

---

### Task 1: Display-name persistence

**Files:**
- Modify: `apps/api/app/models/user.py`
- Create: `apps/api/app/db/migrations/versions/<revision>_add_user_display_name.py`
- Modify: `apps/api/tests/unit/test_schema.py`

- [ ] Add a failing schema assertion for nullable `users.display_name` with max length 100.
- [ ] Run the focused test and verify it fails because the column is absent.
- [ ] Add the nullable model field and Alembic upgrade/downgrade.
- [ ] Run the focused schema tests and `alembic check`.

### Task 2: Authenticated profile/password API

**Files:**
- Modify: `apps/api/app/api/v1/auth.py`
- Modify: `apps/api/tests/integration/test_auth.py`
- Modify: `docs/api-contract.md`

- [ ] Add failing integration coverage for profile read/update, validation, member access, password validation, password mismatch, token revocation, and inactive users.
- [ ] Implement `PATCH /v1/auth/profile` using the JWT user ID only; support a nullable display name, max 100 characters, and return the current auth payload.
- [ ] Implement `POST /v1/auth/change-password` with current-password verification, confirmation validation, hashing, atomic refresh-token revocation, and no auto-login.
- [ ] Include `display_name` in auth payloads and `/me`.
- [ ] Update the API contract and run focused integration tests plus Ruff checks.

### Task 3: Frontend auth/session contract

**Files:**
- Modify: `apps/web/src/lib/types.ts`
- Modify: `apps/web/src/lib/auth.ts`

- [ ] Add `user_id` and nullable `display_name` to `Session` and auth payload mapping.
- [ ] Add `updateProfile(displayName)` and `changePassword(currentPassword, newPassword, confirmPassword)`.
- [ ] Clear in-memory access/session state after successful password change while preserving the existing refresh flow.
- [ ] Run lint and TypeScript checks.

### Task 4: Account menu and route

**Files:**
- Modify: `apps/web/src/components/AppShell.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/index.css` only when existing tokens are insufficient.

- [ ] Add a keyboard-accessible account trigger showing initials, display name/email fallback, and role.
- [ ] Add Settings and Logout menu actions, outside-click/Escape close, focus restoration, and existing logout behavior.
- [ ] Add authenticated `/app/settings` route without adding Settings to primary navigation.
- [ ] Run frontend checks.

### Task 5: Settings page

**Files:**
- Create: `apps/web/src/pages/SettingsPage.tsx`
- Modify: `apps/web/src/index.css` only for localized styles if needed.

- [ ] Add profile and security cards with visible labels, inline feedback, loading states, password visibility toggles, autocomplete attributes, and accessible error/status wiring.
- [ ] Update the shared session immediately after profile save.
- [ ] Clear session and navigate to `/auth` after successful password change.
- [ ] Run lint, TypeScript, and production build.

### Task 6: Final verification

- [ ] Run API tests, Ruff, format check, and `alembic check`.
- [ ] Run frontend lint, TypeScript, and build.
- [ ] Perform desktop browser walkthrough for admin/member, account menu, profile save/errors, password errors/success, redirect, token revocation, and keyboard behavior.
- [ ] Update the relevant short report if required by the completed work item.
