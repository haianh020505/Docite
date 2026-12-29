# 18: Refuse the Example Secret in Production Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Sửa lỗi tìm thấy khi lên plan: khi chạy production, API chỉ chặn đúng chữ `CHANGE_ME`, còn giá trị mẫu trong `.env.example` (`CHANGE_ME_to_a_long_random_string`) lại được chấp nhận. Repo công khai, nên ai cũng có thể dùng khóa đó để giả token của bất kỳ tổ chức nào. Quan trọng nếu bạn deploy.

**Goal:** The API does not start in production with a secret that is public, empty or short.

**Architecture:** The existing check in `Settings.validate_runtime_settings` also refuses values that start with `CHANGE_ME` or have fewer than 32 characters. The test reads the example file, so the two cannot drift apart again.

**Tech Stack:** Pydantic Settings, pytest.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `fix/secret-guard` from `origin/main`. Development keeps starting with any value.
- Never print a real `SECRET_KEY`.

## Review Focus

1. The value of `.env.example`, `CHANGE_ME`, an empty value, 31 characters → refused, one test parameter each.
2. A generated secret → accepted → `test_production_accepts_a_generated_secret`.
3. `APP_ENV` is not set on a server → the API runs as development, and this check does not run. That stays; it is in the risk table of plan 16, together with the fixed reset code.

## Evidence

Tried on 2026-12-28: with `APP_ENV=production` the example value, an empty value and "short" are accepted today. With the fix all are refused, and the API suite passes.

### Task 1: The fix

**Files:** Modify `apps/api/app/core/config.py` (`validate_runtime_settings`), `apps/api/tests/unit/test_config.py`

- [ ] **Step 1: Test first.** `git apply --include="apps/api/tests/*" "docs/superpowers/specs/2026-12-28-remaining-prototypes/18-secret-guard.patch"`, then `pytest tests/unit/test_config.py -v`. Expected: 3 of the 4 cases of `test_production_rejects_a_weak_secret` fail; `CHANGE_ME` passes.
- [ ] **Step 2:** `git apply --include="apps/api/app/*" "docs/superpowers/specs/2026-12-28-remaining-prototypes/18-secret-guard.patch"`
- [ ] **Step 3: Run** `pytest tests/`, `ruff check .` and `ruff format --check .`. Expected: all pass.
- [ ] **Step 4:** In `README.md`, "Quick start", add the command that makes a secret: `python -c "import secrets; print(secrets.token_urlsafe(32))"`.
- [ ] **Step 5: Commit** `fix: production refuses the example secret`

**Done when:** CI is green.
