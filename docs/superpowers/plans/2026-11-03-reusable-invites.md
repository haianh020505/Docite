# Reusable invites implementation plan

> Execute inline with superpowers:executing-plans; use TDD for invitation behavior and a fresh final review.

**Goal:** Reusable Member codes, single-use Admin codes, active-code reveal/copy and usage counts.
**Architecture:** Extend existing Invite model and atomic claim; encrypted recoverable codes behind an admin-only endpoint. Reuse MembersPage and its API client.
**Stack:** FastAPI, SQLAlchemy/PostgreSQL, Alembic, cryptography/Fernet, React/TypeScript, Lucide.
**Spec:** `docs/superpowers/specs/2026-11-03-reusable-invites-design.md`

## Constraints and review focus
- Seven-day expiry; no usage cap or email invitations; preserve old single-use invites.
- Same-tenant admin authorization for reveal, no plaintext in list/storage, no cache on secret responses.
- Concurrent registrations must count accurately; failed registration rolls back claim.
- Revocation/expiry must win over stale list requests. UI must hide controls on expired/used/revoked codes.
- Preserve unrelated uncommitted work; work in the current checkout, no commit of pre-existing changes.

## Task 1 — Data/API
- [x] Add integration tests in `apps/api/tests/integration/test_invites.py`, adjust old Member single-use expectation in `test_auth.py`; observe failures.
- [x] Add migration 0008 and Invite columns with legacy backfill, constraints.
- [x] Add Fernet dependency/config/security helpers; configure local ignored env key without printing it.
- [x] Update members endpoints, add `/invites/{id}/code`, atomic claim count/status in auth, handle email-conflict rollback.
- [x] Run migration and invite integration/security/config tests. Verify concurrent claims, tenant/role isolation, inactive codes, legacy codes, encryption failure.

## Task 2 — UI
- [x] Extend `Invite` and `backendApi.ts` metadata/reveal API. Keep unused demo data compatible.
- [x] Update MembersPage copy, default masking, Eye/EyeOff/Copy buttons and participation count in desktop and mobile layouts.
- [x] Remove one-session plaintext banner; show success feedback; keep clipboard fallback scoped to active code. Refresh status on focus and expiration.
- [x] Build/lint and browser checks: create, copy while hidden, reveal/hide, reload, revoke, expiry, Admin vs Member, legacy and mobile overflow.

## Task 3 — Docs and verification
- [ ] Update brief, decisions, API contract, ERD, current report, env examples and runbook.
- [ ] Run relevant API suite and frontend build/lint; inspect focused diffs and request independent review.
- [ ] Record results/remaining limits and deliver.

## Execution ledger
- Baseline: 22 API unit tests pass; database revision 20261102_0007.
- Ruling: preserve existing dirty checkout to build on current working implementation; do not create a clean worktree missing the user's uncommitted app.
- Ruling: existing codes remain single-use; only newly created Member codes become reusable, avoiding expansion of previously issued invitations.
- API/UI interface: metadata `is_reusable`, `use_count`, `code_available`, ISO `expires_at`; reveal returns `{code}` with no-store.
