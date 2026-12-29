# 11: Attack Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Tấn công thử theo 6 kiểu trong plan gốc, trên máy chủ chạy ở máy bạn với database tạm. Bản nháp đã chạy ngày 28/12: cả 15 phép thử đều bị chặn đúng. Còn lại là chạy lại trên bản cuối, thêm một test vào CI và viết báo cáo.

**Goal:** The six attacks of week 13 are run against the release candidate, and the one without an automated test gets one.

**Architecture:** `attack_review.py` talks HTTP to a running local API and prints PASS or FAIL per attack. The forged-token attack becomes an integration test.

**Tech Stack:** Python, httpx, pytest.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `test/attack-review` from `origin/main`. No change under `apps/api/app/`.
- Only against an API on this machine with the throwaway database. The script refuses other addresses and leaves its data behind.
- A successful attack: stop, tell the user, write its own plan.

## Review Focus

1. The script passes because the server rejects everything → it also checks that the honest calls work (upload, invite, first refresh); they raise an error otherwise.
2. The file name attack is accepted on purpose (201), because only the stored path matters → the script checks the disk.

## Evidence

| Attack (`docs/PLAN.md`, week 13) | Automated test today | Result on 2026-12-28 |
|---|---|---|
| Changed tenant in the token, unsigned token | none → this plan | 401, 401 |
| Guessed document id: read, text, file, change, delete | `test_cross_tenant_documents_and_members`, `test_other_tenant_gets_404` | 404 five times |
| Chat of another user, also as admin | `test_chat_is_private_to_its_owner_even_for_admins` | 404, 404 |
| Replayed refresh token | `test_register_login_me_and_refresh_rotation` | 401, and the new token is revoked too |
| Used and revoked invite | `test_concurrent_claims`, `test_inactive_codes_cannot_join_or_reveal` | 400, 400 |
| File name with `../` | plan 2 | nothing outside the tenant folder |
| 100 MB file (added) | plan 17 | 413, but the API first loads the whole file into memory → plan 17 |

### Task 1: The missing test

- [ ] **Step 1:** `git apply "docs/superpowers/specs/2026-12-28-remaining-prototypes/11-forged-token-test.patch"`
- [ ] **Step 2: Run** `pytest tests/integration/test_security_boundaries.py -v` from `apps/api/` on the throwaway database. Expected: all pass, `test_token_with_another_tenant_is_rejected` among them.
- [ ] **Step 3: Prove that it can fail.** In `app/core/security.py` add `"verify_signature": False` to the decode options. Expected: that test fails. Undo it.
- [ ] **Step 4: Commit** `test: a token cannot name another tenant`

### Task 2: The review

- [ ] **Step 1:** Start the API as in plan 10, Task 1, with `UPLOAD_DIR` and `CHROMA_DIR` in a new empty folder.
- [ ] **Step 2: Run** from `apps/api/`: `python "../../docs/superpowers/specs/2026-12-28-remaining-prototypes/attack_review.py" http://127.0.0.1:8000 $env:UPLOAD_DIR`. Expected: 15 PASS, `0 failed`.
- [ ] **Step 3:** The script itself checks where the files were stored. It sends readable PDFs, because the API deletes a file that it cannot process, and a search would then find nothing whatever the code does.
- [ ] **Step 4: Think once more**, 30 minutes, about what is not in the table: password guessing (no rate limit, noted in `api-contract.md`), the fixed reset code in development mode, text inside a PDF that tells the model what to say. Write each down with its risk; do not fix anything here.
- [ ] **Step 5:** Write `docs/reports/attack-review.md` in Vietnamese: the table with fresh results, the commit tried, and the list of Step 4.
- [ ] **Step 6: Commit** `docs: attack review`

**Done when:** the report names the commit of the release candidate. If code under `apps/api/app/` changes later, run Task 2 again.
