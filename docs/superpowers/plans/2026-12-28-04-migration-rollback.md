# 04: Migration Rollback in CI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** CI sẽ tự nâng, hạ rồi nâng lại database ở mỗi PR, có dữ liệu bên trong. Không đụng tới database của bạn.

**Goal:** Every PR proves that the migrations go down and up again, with rows that the downgrades must convert.

**Architecture:** One step in the existing API job, on its own database `docite_rollback`. A seed puts in a claimed reusable invite (migration 0008) and a `report` document (0011). A check runs after the downgrade to 0007, before the tables go.

**Tech Stack:** GitHub Actions, PostgreSQL 16, Alembic, psql.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `ci/migration-rollback` from `origin/main`. No change to any migration.
- **Never run `alembic downgrade` on the development database.** Check that `DATABASE_URL` holds `:55432/` first.

## Review Focus

1. A code that people already used must not become a fresh single-use code → `rollback_check.sql`, first assertion.
2. A document of the newer type is kept, not lost → second assertion.
3. A later migration without a working downgrade → the step itself fails.

## Evidence

Tried on 2026-12-28 on PostgreSQL 16.15: up, seed, down to 0007, check, down to base, up, `alembic check`, all clean. Without the `UPDATE` of 0008 the check fails; without those of 0011 the downgrade itself fails. The step has not run on GitHub yet.

### Task 1: The CI step

**Files:** Modify `.github/workflows/ci.yml` (job `api`, before `Pytest`). Create `apps/api/tests/sql/rollback_seed.sql`, `apps/api/tests/sql/rollback_check.sql`

- [ ] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/04-migration-rollback.patch"`
- [ ] **Step 2: Run it locally**, from `apps/api/`, on a new throwaway database, one command at a time. Expected: every command exits 0, and the last prints `No new upgrade operations detected.`

```powershell
python -m alembic upgrade head
& "$pg\psql.exe" -h 127.0.0.1 -p 55432 -U docite -d docite_test -v ON_ERROR_STOP=1 -f tests/sql/rollback_seed.sql
python -m alembic downgrade 20261102_0007
& "$pg\psql.exe" -h 127.0.0.1 -p 55432 -U docite -d docite_test -v ON_ERROR_STOP=1 -f tests/sql/rollback_check.sql
python -m alembic downgrade base
python -m alembic upgrade head
python -m alembic check
```

- [ ] **Step 3: Commit** `ci: migrations roll back with data`
- [ ] **Step 4: After the push** (on the user's word), read the log of `Migrations roll back`. Expected: green, and it shows the downgrade to base.

**Done when:** the step is green on GitHub. Then the "Migration rollback" lines of `PROGRESS.md` and `BLOCKERS.md` can go (plan 13).
