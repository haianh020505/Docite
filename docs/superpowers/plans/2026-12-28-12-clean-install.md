# 12: Clean Install Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Làm theo README từ một bản clone mới, đúng như người chấm sẽ làm, rồi sửa README ở những chỗ bị kẹt. Đã thấy trước một chỗ: `python` trên máy bạn là 3.10, còn dự án cần từ 3.12.

**Goal:** Someone with only the repository and the README can run Docite, its tests and the evaluation.

**Architecture:** Clone into an empty folder, follow the README word by word, and write down every step that needs knowledge the README does not give. Then fix the README and do it again.

**Tech Stack:** PowerShell, Python 3.12 or later, Node 22, PostgreSQL 16.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `docs/clean-install` from `origin/main`. Only `README.md`, `docs/runbook.md`, `infra/README.md`, `evals/README.md` and `.env.example` files may change. Anything else gets its own plan.
- New virtual environments, new `node_modules`, throwaway database. Copy nothing from the working folder except the Groq key, typed into the new `.env` by the user.
- Check first that drive D has a few GB free: three environments, the PDFs and the models are downloaded again.

## Review Focus

1. The default `python` is older than 3.12 → the README says which version is needed and how to choose it. This machine has 3.10 (default), 3.13 and 3.14.
2. `INVITE_ENCRYPTION_KEY` is missing → 21 API tests and all invites fail; the README must say so beside the test command.
3. The first question downloads 119 MB → the README says so.
4. A clone without the slides of `t4` → the evaluation still runs for the other five tenants.

### Task 1: Follow the README

- [ ] **Step 1:** `git clone https://github.com/haianh020505/Docite.git D:\docite-clean`. Write down the commit.
- [ ] **Step 2:** Follow `README.md` and `infra/README.md` word by word up to the running web app. For each problem write: the command, the message, what was missing.
- [ ] **Step 3:** Create an organisation, upload `t6-d1.pdf`, ask one question. Expected: an answer or the fixed refusal.
- [ ] **Step 4:** Run what CI runs: Ruff and pytest in `apps/api`, `ai` and `evals`; `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm test`, `npm run build`, `npm run test:e2e` in `apps/web`. Expected: all pass.
- [ ] **Step 5:** From `evals/` follow its README: `tools/build_corpus.py`, then `run_eval.py --label clean --tenant eval-t1 --limit 5`, twice with `--reuse-index` the second time. Expected: leaks 0, and the same Recall@5 and MRR in both reports (`docs/PLAN.md`, week 12: a repeatable report).

### Task 2: Fix the instructions and repeat

- [ ] **Step 1:** Fix every problem of Task 1 where the reader meets it. Known ones: the Python version, the `dev` extras (`pip install -e "../../ai[dev]" -e ".[dev]"`) for the tests, and the invite key for the tests.
- [ ] **Step 2:** Delete `D:\docite-clean`, clone the branch, and follow the new text again. Expected: no step needs anything that is not written there.
- [ ] **Step 3:** Delete the clone. **Commit** `docs: instructions that work from a clean clone`

**Done when:** the second pass has no notes.
