# 01: Upload Limit Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Chỉ thêm test, không sửa code ứng dụng. Chứng minh giới hạn 20 MB mỗi tệp, dung lượng và số tài liệu của tổ chức, kể cả khi 5 người upload cùng lúc vào chỗ trống cuối.

**Goal:** CI fails if any upload limit moves by one, or if simultaneous uploads can pass it.

**Architecture:** One new integration test file that uses the `context` and `quota` helpers of `test_document_delete.py`. The race test holds the tenant row, so every upload reaches its quota check before any can finish.

**Tech Stack:** pytest, httpx ASGI transport, PostgreSQL 16.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `test/upload-limits` from `origin/main`. No change under `apps/api/app/`.
- Run against the throwaway database, with a temporary `INVITE_ENCRYPTION_KEY`.
- Limits, from `brief.md`: 20 MB per file, 20 documents and 200 MB per tenant, HTTP 413.

## Review Focus

1. A file of exactly 20 MB is accepted, one byte more is not → `test_file_size_limit_is_inclusive`.
2. An upload that exactly fills the storage is accepted → `test_storage_limit_is_inclusive`.
3. Five uploads for one free slot: one gets in, and the count stays right → `test_simultaneous_uploads_cannot_pass_the_document_limit`.

## Evidence

Tried on 2026-12-28. The code is already right: 3 tests pass. A first version without the held row still passed after the row lock was removed, so it proved nothing. The version in the patch fails.

### Task 1: The tests

**Files:** Create `apps/api/tests/integration/test_upload_limits.py`

- [ ] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/01-upload-limits.patch"`
- [ ] **Step 2: Run** `pytest tests/integration/test_upload_limits.py -v` from `apps/api/`. Expected: 3 passed.
- [ ] **Step 3: Prove that they can fail.** Make each edit in `app/api/v1/documents.py`, run the file, then undo it.

| Edit | Must fail |
|---|---|
| remove `.with_for_update()` from the `select(Tenant)` in `upload_document` | the simultaneous test |
| `document_count >=` becomes `>` | the simultaneous test |
| `size > MAX_FILE_BYTES` becomes `>=` | the file size test |
| `+ size > tenant.storage_quota_bytes` becomes `>=` | the storage test |

- [ ] **Step 4:** `git diff --stat -- app` prints nothing. Run `pytest tests/`, `ruff check .` and `ruff format --check .`. Expected: all pass.
- [ ] **Step 5: Commit** `test: upload limits and simultaneous uploads`

**Done when:** the PR's CI is green and the table of Step 3 is in the PR description.
