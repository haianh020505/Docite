# 02: Hostile File Name Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Chỉ thêm test. Chứng minh tên tệp như `../../evil.pdf` không bao giờ trở thành đường dẫn trên ổ đĩa.

**Goal:** CI fails if an uploaded file name can choose where a file is written.

**Architecture:** One parametrized integration test. The upload folder is two levels below the test's own folder, so a name that climbs out still lands where the test looks.

**Tech Stack:** pytest, httpx ASGI transport, PostgreSQL 16.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `test/upload-filenames` from `origin/main`. No change under `apps/api/app/`.
- Run against the throwaway database.
- Files live at `UPLOAD_DIR/<tenant_id>/<document_id>.pdf`; the original name is only shown (`docs/PLAN.md`, week 5).

## Review Focus

1. Unix and Windows separators, relative and absolute names → the four parameters of `test_hostile_filename_stays_in_the_tenant_folder`.
2. The file is still served to its owner afterwards → the same test reads it back.
3. On Linux, `..\\..\\evil.pdf` is shown with its backslashes, because they are ordinary characters there. That is harmless, so the test checks only `/` in the shown name.

## Evidence

Tried on 2026-12-28: 4 passed. With the file name used as the path, all 4 fail.

### Task 1: The tests

**Files:** Create `apps/api/tests/integration/test_upload_filenames.py`

- [ ] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/02-upload-filenames.patch"`
- [ ] **Step 2: Run** `pytest tests/integration/test_upload_filenames.py -v` from `apps/api/`. Expected: 4 passed.
- [ ] **Step 3: Prove that they can fail.** In `app/api/v1/documents.py` replace `f"{document_id}.pdf"` with `file.filename` in the line that builds `path`. Expected: 4 failed. Undo it, then delete any `evil.pdf` that this wrote outside the test folder (on 2026-12-28 it left `C:\etc\evil.pdf`).
- [ ] **Step 4:** `git diff --stat -- app` prints nothing. Run `pytest tests/`, `ruff check .` and `ruff format --check .`. Expected: all pass.
- [ ] **Step 5: Commit** `test: file names never become paths`

**Done when:** the PR's CI is green. It runs on Linux, so it also covers the other path rules.
