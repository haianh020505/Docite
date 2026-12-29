# 17: Refuse Oversized Files Before Reading Them Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Sửa lỗi tìm thấy khi lên plan: API đọc cả tệp vào bộ nhớ rồi mới từ chối vì quá 20 MB. Thử tệp 300 MB thì mức bộ nhớ cao nhất tăng khoảng 200 MB. Bản sửa chỉ đổi thứ tự vài dòng.

**Goal:** A file over 20 MB is refused without being loaded into memory.

**Architecture:** Starlette already knows the size of the received file (`UploadFile.size`). The limit is checked on it before `read()`.

**Tech Stack:** FastAPI, Starlette, pytest.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `fix/oversized-upload` from `origin/main`. **Needs plan 1 merged** (same test file).
- Status codes and messages stay the same: 413, "Tệp vượt quá giới hạn 20 MB.", also for an empty file.

## Review Focus

1. Exactly 20 MB still works → `test_file_size_limit_is_inclusive` (plan 1).
2. An empty file is still refused → `size == 0` stays.
3. **What this does not fix:** the server still receives the whole body and keeps it in a temporary file, even from someone who is not signed in. A limit for that belongs in the web server in front of the API. Write it in the risk table of plan 16.

## Evidence

Measured on 2026-12-28 with a 300 MB file: 413, and the highest memory use of the API process went from 1,039 to 1,239 MB. The earlier peak from start-up hides part of the real cost. With the fix, the whole API suite passes.

### Task 1: The fix

**Files:** Modify `apps/api/app/api/v1/documents.py` (`upload_document`), `apps/api/tests/integration/test_upload_limits.py`

- [ ] **Step 1: Test first.** `git apply --include="apps/api/tests/*" "docs/superpowers/specs/2026-12-28-remaining-prototypes/17-oversized-upload.patch"`, then `pytest tests/integration/test_upload_limits.py -v`. Expected: `test_oversized_file_is_refused_without_reading_it` fails with "the whole file was read into memory".
- [ ] **Step 2:** `git apply --include="apps/api/app/*" "docs/superpowers/specs/2026-12-28-remaining-prototypes/17-oversized-upload.patch"`
- [ ] **Step 3: Run** `pytest tests/`, `ruff check .` and `ruff format --check .`. Expected: all pass.
- [ ] **Step 4: Measure once** with the API running: upload a 300 MB file and compare `(Get-Process -Id <pid>).PeakWorkingSet64` before and after. Expected: it grows by less than 20 MB.
- [ ] **Step 5: Commit** `fix: refuse oversized files before reading them`

**Done when:** CI is green and the measurement is in the PR description.
