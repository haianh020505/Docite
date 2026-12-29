# 06: Chroma Benchmark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Đo tốc độ ghi và tìm của Chroma trên laptop, với 2.000, 8.000 và 20.000 đoạn. Không cần mạng. Đây là plan có thể bỏ nếu thiếu thời gian.

**Goal:** The report can say how fast Chroma writes and searches here, and how that changes with size.

**Architecture:** A small script fills temporary collections of 4 tenants with random vectors through the shipped `ChromaVectorStore`, then times 200 tenant-filtered searches.

**Tech Stack:** Python, ChromaDB, NumPy.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `docs/chroma-benchmark` from `origin/main`. No change to `ai/`.
- Measure on an idle machine with other programs closed; never beside an eval run.
- The script measures the shipped class, with the shipped filter and 30 results.

## Review Focus

1. Random vectors are harder to search than real ones, so the report must say that the data is made up.
2. A leak count above 0 is a security defect: stop and tell the user.
3. A first run right after start-up is slower. Run twice and report the second.

## Evidence

A small trial on 2026-12-28, beside other programs, so not for the report: 8,000 chunks, search 23.9 / 27.3 ms (p50 / p95), write 1.7 ms per chunk, 0 leaks. Search time grew with size: 5.8, 9.4, 23.9 ms at 400, 2,000 and 8,000 chunks.

### Task 1: Measure and report

**Files:** Create `evals/tools/bench_chroma.py`, `docs/reports/benchmark-chroma.md`. Modify `evals/README.md` (the `tools/` row)

- [ ] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/06-bench-chroma.patch"`
- [ ] **Step 2: Run twice** from `evals/`: `../ai/.venv/Scripts/python.exe tools/bench_chroma.py`. Expected: three rows (2,000, 8,000 and 20,000 chunks), leaks 0 in each. If p50 differs by more than 30% between the runs, the machine was busy: find out what ran, and repeat.
- [ ] **Step 3: Write the report** in Vietnamese, one page: machine (i5-8250U, 8 GB), Chroma version (`pip show chromadb`), the table, the real index for comparison (9,067 chunks take 81 MB), and what limits the time. State whether one full tenant (20 documents) stays under 100 ms at p95.
- [ ] **Step 4:** Run `ruff check .` in `evals/`. Expected: clean.
- [ ] **Step 5: Commit** `docs: Chroma benchmark`

**Done when:** the report holds the numbers of the second run and says what they do not show.
