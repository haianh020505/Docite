# 08: ROUGE-L for All Six Tenants Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Chạy đánh giá câu trả lời cho 4 tổ chức: ba tổ chức chưa có số của bản hiện tại, và `t4` chạy lại vì số cũ đo trước lần sửa cuối. Tốn 48 lượt gọi Groq. Không sửa code. Kết quả cũng là số "trước khi sửa" của plan 9.

**Goal:** The current version has ROUGE-L, MRR and Recall@5 for all six tenants, on the same 12 questions each.

**Architecture:** The existing runner, on copies of the existing index. `t1` and `t6` keep their runs of 2026-12-26.

**Tech Stack:** `evals/run_eval.py`, Groq.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `docs/rouge-six-tenants` from `origin/main`. No code change.
- 48 Groq calls (4 tenants, 12 questions). The project notes say about 100 a day; do not combine with another plan on one day.
- `evals/reports/` and `evals/.work/` are git-ignored: numbers go into the report by hand.
- Run before plan 9 is merged. Otherwise there is no "before".

## Review Focus

1. A question that failed because of a rate limit has no score → `Generation failed` must be 0, or the tenant is run again.
2. `t4-a06` was refused by mistake in the old run and answered in the final version → that is why `t4` runs again.
3. Cross-tenant leaks above 0 → stop and tell the user.

## Evidence

The runs of 2026-12-26 give ROUGE-L 0.568 (`t1`), 0.547 (`t4`) and 0.260 (`t6`). Only the baseline before Phase 1 has ROUGE-L for `t2` and `t3` (0.276 and 0.272), and `t5` has none.

### Task 1: The four runs

- [ ] **Step 1: Copy the index and its report** for each label, from `evals/`:

```powershell
foreach ($t in "t2","t3","t4","t5") {
  Copy-Item -Recurse .work/chroma/phase3-rerank ".work/chroma/answers-$t"
  Copy-Item reports/phase3-rerank.json "reports/answers-$t.json"
}
```

- [ ] **Step 2: Run**, one after the other, changing `t2` to `t3`, `t4` and `t5`:

```powershell
../ai/.venv/Scripts/python.exe .work/run_with_groq.py --label answers-t2 --reuse-index --tenant eval-t2 --limit 12 --with-generation
```

Expected in each `reports/answers-tN.md`: Questions 12, Generation failed 0, Cross-tenant leaks 0.
- [ ] **Step 3: Read** every answer with ROUGE-L below 0.2 against its PDF page. Label it wrong, right in other words, or not found. ROUGE-L alone does not tell these apart.

### Task 2: Report

**Files:** Modify `docs/reports/phase-3b-reranker-refusal.md` (new section "ROUGE-L trên đủ sáu tổ chức")

- [ ] **Step 1:** Add one table: tenant, Recall@5, MRR, ROUGE-L, wrong answers found by reading. Then the average over 72 questions, the date and the model. Say that the numbers of `t1` and `t6` come from 2026-12-26.
- [ ] **Step 2: Commit** `docs: ROUGE-L for all six tenants`

**Done when:** done criterion 3 of `brief.md` holds for the current version with six tenants. Keep the reports `answers-t2` to `answers-t5`, `phase3-answers-t1` and `phase3-answers-t6`; plan 9 compares with them.
