# 07: Groq Benchmark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Đo thời gian Groq viết câu trả lời và số token mỗi câu, trên 20 câu hỏi thật. Tốn tối đa 20 lượt gọi. Đây là plan có thể bỏ nếu thiếu thời gian.

**Goal:** The report can say how long a user waits for an answer, how much of that is Groq, and how many tokens an answer costs.

**Architecture:** A script asks 20 answerable questions spread over all six tenants through the shipped `answer_question`, one every 30 seconds, and times the Groq call inside it. SDK retries are off, so a rate limit shows up as a failure and not as a slow answer.

**Tech Stack:** Python, Groq SDK, the evaluation index.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `docs/groq-benchmark` from `origin/main`. No change to `ai/`.
- At most 20 Groq calls. The project notes say about 100 requests a day on this account; do not run on the same day as plan 9.
- The script reads only `GROQ_API_KEY` and `GROQ_MODEL` from `apps/api/.env` and prints neither.

## Review Focus

1. A rate limit in the middle → the question is listed as failed and left out of the times.
2. The first question also loads the reranker → it is in the "max" column; say so in the report.
3. A refused question makes no call → the script prints answers and Groq calls separately.

## Evidence

Tried on 2026-12-28 with a fake Groq: the table comes out right. **Never run against the real one**, so the limits of `openai/gpt-oss-120b` on this account are unproven.

### Task 1: Measure and report

**Files:** Create `evals/tools/bench_groq.py`, `docs/reports/benchmark-groq.md`. Modify `evals/README.md` (the `tools/` row)

- [ ] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/07-bench-groq.patch"`
- [ ] **Step 2: Try one question** from `evals/`: `../ai/.venv/Scripts/python.exe tools/bench_groq.py --label phase3-rerank --count 1`. Expected: `answers 1, Groq calls 1, failed 0`.
- [ ] **Step 3: Run** the same with `--count 19` (about 10 minutes). Expected: failed 0. With failures, run once more with `--pause 60` the next day; do not raise the number of calls.
- [ ] **Step 4: Write the report** in Vietnamese, one page: model name, date and hour, the table, and what limits the time a user waits: searching and reranking, or Groq. Give the number of answers a day that 200,000 tokens allow (`DECISIONS.md`, "LLM") from the measured tokens.
- [ ] **Step 5:** Run `ruff check .` in `evals/`. Expected: clean.
- [ ] **Step 6: Commit** `docs: Groq benchmark`

**Done when:** the report explains where the waiting time goes, with numbers.
