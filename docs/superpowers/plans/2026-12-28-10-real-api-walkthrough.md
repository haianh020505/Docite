# 10: Walkthrough with the Real API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Tóm tắt cho người duyệt:** Dùng thử toàn bộ sản phẩm trên trình duyệt với API, database và Groq thật, vì 193 test trình duyệt hiện nay đều dùng API giả. Không sửa code: lỗi nào tìm được thì dừng, báo bạn và viết plan sửa riêng.

**Goal:** Every flow of week 10 is seen working in a browser against the real API after the UI changes of 2026-12-26.

**Architecture:** The API and the web app run from `main` on a throwaway database, upload folder and Chroma folder. Two browser profiles play the admin and the member.

**Tech Stack:** FastAPI, Vite, PostgreSQL 16, Groq, the built-in browser.

**Spec:** `docs/PLAN.md` and the decisions in `2026-12-28-00-remaining-overview.md`, which also holds the shared constraints and the throwaway-database commands.

## Global Constraints

- Branch `docs/real-api-walkthrough` from `origin/main`. No code change.
- Never the development database, `apps/api/storage` or real accounts. All accounts end in `@walkthrough.test`.
- About 5 Groq calls. The Groq key comes from `apps/api/.env` and is never printed.
- A defect: note the steps and a screenshot, tell the user, and write its own plan. Go on with the steps that do not depend on it.

## Review Focus

1. A role change or deactivation while the member's page is open → the next action says so in Vietnamese and leads to sign-in where needed.
2. Reload in the middle of an upload or an answer → the page shows the true state.
3. 375 px → every step below still works.

### Task 1: Start

- [ ] **Step 1:** Throwaway database, then from `apps/api/` in the same window:

```powershell
$env:UPLOAD_DIR = "$env:TEMP\docite-walk\uploads"; $env:CHROMA_DIR = "$env:TEMP\docite-walk\chroma"
python -m alembic upgrade head
python -m uvicorn app.main:app --port 8000
```

- [ ] **Step 2:** `npm run dev` in `apps/web/`. Open `http://localhost:5173` in two separate profiles, A (admin) and B (member).

### Task 2: The steps

Each is done at 1440 px, then steps 3 to 7 again at 375 px. Write down pass or fail, and what was seen.

| # | Do | Pass when |
|---|---|---|
| 1 | A creates "Tổ chức A" | A is in the app; the sidebar shows the name |
| 2 | A creates a member code and copies it; B joins with it | B is in the app without upload, member and quota controls |
| 3 | A uploads `t6-d2.pdf` (25 pages) by dragging, reloads while it is processing | "Đang xử lý", then "Sẵn sàng" without another reload; quota 1/20 |
| 4 | A uploads the same file again, then a `.txt` renamed to `.pdf` | two different errors in Vietnamese; quota unchanged |
| 5 | A uploads `t2-d1.pdf`; B asks `t2-a02` from `questions.jsonl` | an answer with numbered sources; a click opens page 28 with the passage highlighted |
| 6 | B asks `t2-n07` (Bắc – Nam railway) | the fixed sentence, the hint, no sources; the same after a reload |
| 7 | B renames the chat, starts a second one, deletes it | the list is right after a reload |
| 8 | A looks for B's chat | nothing of B is visible; B's chat address opened by A shows not found |
| 9 | A makes B an admin, then a member again | B's next page load shows the matching controls |
| 10 | A deactivates B | B's next action ends at sign-in; B cannot sign in |
| 11 | A reactivates B | B signs in with the old password and still has the chat |
| 12 | A tries to deactivate themself as the only admin | refused in Vietnamese |
| 13 | A deletes `t2-d1.pdf` | quota falls; B's old answer shows "Tài liệu đã bị xoá" instead of the source |
| 14 | A creates "Tổ chức B" with a new account in profile B | no document, member or chat of "Tổ chức A" |
| 15 | B asks for a new password; the development code is in `apps/api/app/api/v1/auth.py` | the new password works, the old one does not |
| 16 | Stop the API while a page is open, act, start it again | "Không thể kết nối máy chủ." and work goes on after a retry; nobody is signed out |
| 17 | Kill the API while a document is processing, start it again | the document is "Lỗi" with "Xử lý bị gián đoạn do máy chủ khởi động lại"; quota is back |
| 18 | Both sign out, then press Back | no data is visible |

- [ ] **Step 1:** Run the table.
- [ ] **Step 2:** In the network panel, no request of steps 1 to 14 carries `tenant_id` in its address or body.

### Task 3: Report

**Files:** Create `docs/reports/real-api-walkthrough.md`

- [ ] **Step 1:** Write it in Vietnamese: the table with results, screenshots of steps 5, 6 and 13, the commit tried, and what was not tried (a real phone, a screen reader, Safari).
- [ ] **Step 2:** Stop both servers and the throwaway database. Delete `$env:TEMP\docite-walk`.
- [ ] **Step 3: Commit** `docs: walkthrough with the real API`

**Done when:** every row has a result, and every failure has its own plan or the user's word that it is accepted.
