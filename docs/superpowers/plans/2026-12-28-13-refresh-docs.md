# 13: Refresh Outdated Docs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Sửa các tài liệu đang nói sai về hiện trạng. Không sửa code. Các file đang chờ commit (`GLOSSARY.md`, `PRODUCT.md`, các plan cũ…) chỉ được commit khi bạn đồng ý từng nhóm.

**Goal:** The project documents describe the product as it is.

**Architecture:** Text edits only, one file after the other, each checked against code or a report.

**Tech Stack:** Markdown.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `docs/refresh` from `origin/main`. No code.
- Reports of past weeks are history: change only their status lines.
- Run after plans 1 to 5, 9 and 10, so that this is done once. If one of them is dropped, write that.

## Review Focus

1. A sentence that was true once and is copied into the final report → every number gets its date and source.
2. The brief is the contract with the teacher → change only the two rules below, and mark each with its decision date.

### Task 1: The edits

| File | Says today | Must say |
|---|---|---|
| `brief.md`, "ACCOUNT & ACCESS" | "An invite code is single use" | a member code works for many people until it expires, an admin code for one person (decided 2026-11-11) |
| `brief.md`, same section | "The system sends no emails" | no invitation emails; the only email is the code for a new password |
| `docs/PROGRESS.md`, "Baseline đã chạy" | 83 and 6 tests, migration `0008`, 2 unformatted files | the numbers of the last CI run on `main` with its link, migration `0011` |
| `docs/PROGRESS.md`, "Tuần" | weeks 9 to 12 "Chưa làm", "Frontend vẫn còn localStorage mock" | one row per week with status, evidence and link; week 9: private chat done, query variants dropped on 2026-12-28 with the reason |
| `docs/PROGRESS.md`, "Skills/plugins khả dụng trong phiên" | a list of tools | delete the section |
| `docs/PROGRESS.md`, "Quyết định tiếp theo" | three old items | what is left in `2026-12-28-00-remaining-overview.md` |
| `docs/BLOCKERS.md` | rollback not run, old counts | no open blocker, or what is really open |
| `docs/tenancy-and-privacy.md`, "Required security tests" | `test_cross_tenant_documents`, `test_forbidden_role_invite` | `test_cross_tenant_documents_and_members`, `test_reveal_and_management_require_same_tenant_admin`, each with its file |
| `docs/api-contract.md`, password reset | reset links, `PASSWORD_RESET_TOKEN_MINUTES`, `GET /reset-password/verify` | the code flow in `apps/api/app/api/v1/auth.py`: `forgot-password`, `forgot-password/verify`, `reset-password` with `recovery_proof`; 10 minutes, 5 tries |
| `docs/api-contract.md`, change password | one step | the three steps in `auth.py` |
| `docs/DECISIONS.md`, "Query variants" | "Not built in Phase 3. If built…" | dropped on 2026-12-28: Recall@5 is 0.980 and each variant costs a Groq request |
| `docs/reports/ui-fixes.md`, `ui-quality.md` | "chưa push" | merged on 2026-12-25 and 2026-12-26, with the PR numbers |
| `docs/README.md` | `api-contract.md` is a "headings scaffold" | REST API contract |

- [ ] **Step 1:** Make each edit after reading the code or report it describes. If the code disagrees with this table, the code is right; tell the user.
- [ ] **Step 2: Check.** `rg -n "chưa push|localStorage mock|single use|sends no emails|PASSWORD_RESET_TOKEN_MINUTES|headings scaffold" brief.md docs --glob "!docs/superpowers/**"` prints nothing. Every test named in `tenancy-and-privacy.md` is found by `rg` under `apps/api/tests` or `ai/tests`.
- [ ] **Step 3: Commit** `docs: describe the product as it is`

### Task 2: Files waiting for a commit

- [ ] **Step 1: Ask the user** once, by group: (a) the two new terms in `GLOSSARY.md`; (b) `PRODUCT.md`; (c) the plans, specs and prototypes in `docs/superpowers/`; (d) `packages.find` in `apps/api/pyproject.toml`; (e) `.agents/`, tool files that probably belong in `.gitignore`. The repository is public.
- [ ] **Step 2:** Commit only the groups they accept, one commit each. Never `git add -A`.

**Done when:** the check of Step 2 is clean and `git status` holds only what the user chose to keep local.
