# 09: Neighbouring Passages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Tính năng duy nhất trong đợt này. Khi một mục dài bị cắt thành nhiều đoạn, gửi thêm đoạn liền trước và liền sau của 2 đoạn đầu cho mô hình, nếu cùng mục. Chỉ merge khi câu trả lời thật tốt hơn ít nhất 3 câu trên 72. Không đạt thì bỏ code và ghi vào báo cáo.

**Goal:** Answers use the whole clause when a long section was cut into several chunks.

**Architecture:** `answer_question` puts the neighbours of the two best passages beside them, only from the same document and section. `retrieve()`, the threshold and the prompt stay as they are. Each neighbour gets its own number, so a citation opens the text that was used.

**Tech Stack:** Python 3.12, ChromaDB, pytest, the runner in `evals/`, Groq.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Decisions

| # | Decision |
|---|---|
| N1 | Neighbours (`chunk_index` − 1 and + 1) of the 2 best passages only, same document and same `section_path`. Agreed on 2026-12-28. |
| N2 | A neighbour is a passage with its own number. `docs/PLAN.md` wanted neighbours only as extra context under the found passage's citation; then the reader would highlight a passage that does not hold the sentence. **Claude's choice, for the user to confirm with this plan.** |
| N3 | An answer without numbers lists only the found passages as sources, as today. |
| N4 | The gate, fixed before measuring and agreed on 2026-12-28: at least 3 more answers better than worse out of 72, read without knowing which is which; ROUGE-L average at most 0.02 lower; no new false "not found". |
| N5 | If N4 fails, the code is not merged. The numbers go into the report. |

## Evidence

Offline on all 300 questions, on 2026-12-28, with e5-small tokens:

| Sent to the model | Tokens, mean / p95 / max | All numbers of the reference answer | Required text (`t5`, `t6`) |
|---|---|---|---|
| 5 passages, as today | 1,147 / 1,889 / 2,222 | 192/201 | 27/46 |
| **+ neighbours of the best 2, same section** | **1,511 / 2,864 / 3,360** | **194/201** | **29/46** |
| + neighbours of all 5, same section | 2,121 / 3,798 / 5,482 | 195/201 | 30/46 |
| + neighbours of all 5, any section | 2,609 / 4,537 / 5,658 | 196/201 | 30/46 |

- 5,729 of 9,067 chunks are followed by a chunk of the same section.
- **The gain may be small.** Asked how many years in prison smuggling carries, search returns the articles on banned goods, because the amending law never repeats the word "buôn lậu" in Điều 188. Neighbours cannot fix that.
- The change is written and tested: `ai` 219 passed, `evals` 72 passed. Its effect on real answers is unknown.

## Global Constraints

- Branch `feat/neighbour-passages` from `origin/main`. **Needs plan 8**, which supplies the "before".
- Every Chroma call passes `tenant_id`. No re-ingest, no migration, no prompt change, no new dependency, no web change.
- 72 Groq calls, on a day without other Groq work.

## Review Focus

1. The next chunk belongs to another article → not sent → `test_best_hits_are_sent_with_their_neighbours`.
2. Two found passages stand side by side → no passage is sent twice → same test, last case.
3. First or last chunk of a document → no error → same test and `test_get_chunks_stays_in_the_tenant`.
4. Another tenant's document id reaches `get_chunks` → nothing comes back → `test_get_chunks_stays_in_the_tenant`.
5. The model cites a neighbour → that neighbour is the source shown → `test_neighbour_is_a_source_only_when_cited`.

## File structure

| File | Change |
|---|---|
| `ai/src/docite_ai/vectorstore/{base,chromadb}.py` | `get_chunks(document_id, tenant_id, chunk_indexes) -> list[PageChunk]` |
| `ai/src/docite_ai/pipeline.py` | `_with_neighbours(hits, tenant_id) -> list[PageChunk]`, used by `answer_question` |
| `ai/src/docite_ai/config.py` | `top_k_expand: int = 2` |
| `evals/tools/blind_pairs.py`, `evals/tests/test_blind_pairs.py` | the blind comparison |

### Task 1: The code

- [x] **Step 1: Tests first.** `git apply --include="ai/tests/*" "docs/superpowers/specs/2026-12-28-remaining-prototypes/09b-neighbours.patch"`, then `pytest tests -q` in `ai/`. Expected: the new tests fail, because `_with_neighbours` and `get_chunks` do not exist.
- [x] **Step 2:** `git apply --include="ai/src/*" "docs/superpowers/specs/2026-12-28-remaining-prototypes/09b-neighbours.patch"`
- [x] **Step 3: Run** `pytest tests -q` and `ruff check src tests` in `ai/`, and `python -m pytest tests -q` in `evals/`. Expected: all pass.
- [x] **Step 4: Commit** `feat: send neighbouring passages of the same section`

### Task 2: The blind comparison tool

- [x] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/09a-blind-pairs.patch"`
- [x] **Step 2: Run** `python -m pytest tests/test_blind_pairs.py -q` in `evals/`. Expected: 4 passed.
- [x] **Step 3: Commit** `test: blind comparison of two eval runs`

### Task 3: The gate

**State on 2026-12-29:** Tasks 1 and 2 and Step 1 are done on the local branch `feat/neighbour-passages` (`7154cad`, `be875d7`; worktree `.claude/worktrees/neighbour-passages`). Step 1 gave Recall@5 0.980, MRR 0.891, 0 leaks. Only `t6-a10` found other passages, and `main` does the same: Chroma's approximate search can swap a passage between runs. Go on with Step 2 on a day with 72 free Groq calls. Run it from the main checkout's `evals/`, with `PYTHONPATH` set to the worktree's `ai/src`, or it measures the old code.

- [x] **Step 1: Time.** From `evals/`, copy the index and report of `phase3-rerank` to `neighbours-time` and run `run_eval.py --label neighbours-time --reuse-index --split tune` without Groq. Expected: Recall@5 0.980, MRR 0.890, leaks 0 and latency as before, because `retrieve()` did not change.
**State on 2026-12-29, 15:20:** Step 2 is done for `t1` to `t4` (0 failed). `t5` lost 4 questions (`a08` to `a11`) to Groq's daily limit, and `t6` was not run. Do not use `reports/neighbours-t5.json`, and `reports/neighbours-t6.json` is still the copy of `phase3-rerank`. Left: `t5` and `t6` in full, 24 calls, after about 12:30 on 2026-12-30. The account allows 100 requests and 200,000 tokens in 24 hours; both were nearly used up. The branch has `main` merged in, so the README conflict is gone. Do not read the answers before the verdicts are written.

- [ ] **Step 2: Answers.** As in plan 8, Task 1, for all six tenants with labels `neighbours-t1` to `neighbours-t6`. Expected: Generation failed 0 in each.
- [ ] **Step 3: Pairs**, from `evals/`:

```powershell
../ai/.venv/Scripts/python.exe tools/blind_pairs.py make --base phase3-answers-t1 answers-t2 answers-t3 answers-t4 answers-t5 phase3-answers-t6 --new neighbours-t1 neighbours-t2 neighbours-t3 neighbours-t4 neighbours-t5 neighbours-t6
```

- [ ] **Step 4: Verdicts.** A reader who has not opened `key.json` or the reports fills in `.work/blind/verdicts.csv`. The rule: the answer that is right against the reference answer and its PDF page wins; both right or both wrong is `=`; style and length do not count. The user reads, or a fresh agent if the user says so.
- [ ] **Step 5: Decide.** `tools/blind_pairs.py score`, then:

| Check | Pass |
|---|---|
| Better minus worse | ≥ 3 |
| ROUGE-L average of the 72 | ≥ plan 8's average − 0.02 |
| Questions answered in plan 8 that now say "not found" | 0 |
| Cross-tenant leaks | 0 |

Any miss: **stop, show the user the table, and do not merge.** Do not change `top_k_expand` and try again on the same questions. The model is not fully repeatable, so a result of exactly 3 is weak evidence; say so.

### Task 4: Docs

- [ ] **Step 1:** Write `docs/reports/neighbour-passages.md` in Vietnamese: goal, the gate table, every question that got worse, tokens, risks. Write it also when the gate fails.
- [ ] **Step 2: If it passed**, also update `DECISIONS.md` (new row "Context"), `architecture.md` (step between the guard and Groq) and week 8 in `PROGRESS.md`, then look at the real chat: ask `t2`'s law about Điều 188, click a citation of a neighbour, and see that passage highlighted.
- [ ] **Step 3: Commit** `docs: neighbouring passages results`

**Done when:** the gate table is in the report, and the code is merged or dropped because of it.
