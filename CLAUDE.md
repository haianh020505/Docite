# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in this repository.

## Workflow Rules: Superpowers + Brainstorming + Ponytail (Quy tắc làm việc bắt buộc)

Bất kỳ yêu cầu/task nào (dù lớn hay nhỏ) đều phải tuân thủ nghiêm ngặt quy trình kết hợp 3 kỹ năng: **using-superpowers**, **brainstorming** và **ponytail**.

### 1. Phase 1: Skill Intake & Kỷ luật quy trình (`using-superpowers`)
- **Skill First**: Trước khi viết code hoặc thực hiện hành động thay đổi, luôn kiểm tra và kích hoạt các skill liên quan. Không tự ý nhảy vào viết code bừa bãi.
- **Thứ tự ưu tiên**: Process skills (`brainstorming`, `systematic-debugging`) luôn đi trước implementation skills.
- **Thông báo rõ ràng**: Nêu rõ skill đang sử dụng và mục đích (ví dụ: `Using brainstorming to clarify requirements...` hoặc `Using ponytail for minimal solution...`).

### 2. Phase 2: Định hình giải pháp & Làm rõ yêu cầu (`brainstorming`)
- **Tìm hiểu trước khi hỏi**: Luôn đọc code, kiến trúc và ngữ cảnh dự án trước khi đặt câu hỏi. Không hỏi những gì codebase đã trả lời.
- **Làm rõ và đề xuất phương án**:
  - Với tính năng mới hoặc thay đổi hành vi có độ phức tạp/mơ hồ: trình bày các hướng tiếp cận ngắn gọn (ưu tiên phương án tối giản theo tinh thần Ponytail), chốt phương án trước khi triển khai.
  - Với task nhỏ, yêu cầu đã rõ ràng 100%: nêu vắn tắt giải pháp tối giản và thực hiện ngay.
- **Lập kế hoạch**: Với các task nhiều bước, duy trì checklist/kế hoạch rõ ràng để theo dõi tiến độ.

### 3. Phase 3: Triển khai tối giản chuẩn Senior Dev (`ponytail`)
- **Minimal Effective Diff (YAGNI)**:
  - Đoạn code tốt nhất là đoạn code không cần viết. Giải quyết triệt để bài toán với lượng code mới ít nhất.
  - Tái sử dụng tối đa component, helper, API sẵn có trong repo. Tuyệt đối không thêm abstraction, wrapper, boilerplate hay tính năng suy diễn "để dành cho tương lai".
- **Lười về giải pháp, kỹ về phạm vi**:
  - Chỉ viết lượng code tối thiểu, nhưng phải cập nhật toàn bộ những nơi bị ảnh hưởng (callers, types, tests, edge cases).
  - Nếu có shortcut: để lại comment dạng `shortcut: <giới hạn>, <khi nào cần nâng cấp>`.
- **Báo cáo kết quả gọn gàng**:
  - Cuối mỗi câu trả lời, luôn có 1-2 dòng tóm tắt:
    - Những gì đã bỏ qua / chưa kiểm tra.
    - Bất kỳ rủi ro (risk) nào người dùng cần lưu ý.

## Project

Docite is a multi-tenant document-question-answering SaaS. Users upload PDFs to an organization and ask questions answered only from that organization's documents, with document/page citations. The product is being built according to [brief.md](brief.md) and the staged plan in [docs/PLAN.md](docs/PLAN.md).

The repository is a native-development monorepo:

- `apps/api/`: FastAPI API, SQLAlchemy 2 async models/session, Alembic migrations, local file storage and background ingestion.
- `apps/web/`: Vite 8 + React 19 + TypeScript + Tailwind CSS 4 frontend; UI strings are Vietnamese.
- `ai/`: framework-independent retrieval and generation building blocks. It uses FastEmbed embeddings and ChromaDB, and is consumed by the API.
- `docs/`: architecture, API contract, privacy/tenancy rules, decisions, plan and weekly reports.
- `infra/`: deployment/development notes. The intended local setup uses native PostgreSQL 16, Python and Node; Docker is not part of the intended runtime.

Do not treat `src-CustomGPT/` or `src-docite-temp/` as application code. They are reference material only: do not import, modify or delete them.

## Common commands

Run commands from the directory indicated below. PowerShell is the supported shell in the development environment.

### API

From `apps/api/`:

```powershell
# Create/activate the virtual environment and install API plus AI packages
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e . -e ../../ai

# Start the API with reload
uvicorn app.main:app --reload

# Run all API tests
pytest tests/ -v

# Run one test file, one test, or integration tests
pytest tests/unit/test_schema.py -v
pytest tests/unit/test_schema.py::test_users_keep_global_email_identity_and_active_flag -v
pytest tests/integration/ -v -m integration

# Lint and formatting checks
ruff check .
ruff format --check .

# Apply Ruff's safe formatting/lint fixes when appropriate
ruff check --fix .
ruff format .

# Database migration checks
alembic current
alembic upgrade head
alembic check
```

Integration tests require the PostgreSQL database configured by `DATABASE_URL` and are expected to clean up their transaction-scoped data. Do not run destructive migration commands against the normal development database unless the task explicitly authorizes it and the target database is a disposable test database.

### Frontend

From `apps/web/`:

```powershell
npm install
npm run dev
npm run lint
npx tsc --noEmit -p tsconfig.app.json
npm run build
npm run preview
```

`npm run build` already runs the TypeScript project build before Vite production bundling. Use the package scripts and the checked-in lockfile rather than switching package managers.

### AI package

From `ai/`:

```powershell
pytest tests/ -v
ruff check src/
```

The API editable install command above installs this package for local API development as well.

### Environment and local services

Use the relevant `.env.example` as the template for local settings and keep actual `.env` files untracked. The API expects a local PostgreSQL database and settings such as `DATABASE_URL`, upload/vector-store paths, CORS origins and authentication/model configuration. Never print `.env` contents in command output or reports.

The root README contains the minimal native setup. Uploaded PDFs live below `UPLOAD_DIR`; Chroma vectors live below `CHROMA_DIR`; no `pgvector` extension is required for the current design.

## Architecture and invariants

### Request and tenant boundary

Every tenant-scoped repository, service and vector-store operation must receive a required `tenant_id`. It must be derived from the verified authenticated JWT through the API dependency layer, never from a request body, query parameter or client tenant selector. PostgreSQL tenant-owned rows carry a non-null tenant foreign key; Chroma records carry `tenant_id` metadata and every Chroma query must use `where={"tenant_id": tenant_id}`.

The database schema reinforces this boundary with direct tenant foreign keys and composite foreign keys such as `(document_id, tenant_id)` and `(session_id, tenant_id)`. Preserve those constraints when changing models or migrations. A repository query that can return tenant-owned data without an explicit tenant scope is a security defect.

Chat has an additional user boundary: sessions and messages are visible only to the authenticated user who owns the session. Admin membership privileges do not grant access to another user's chat history.

### API and persistence flow

`apps/api/app/main.py` creates the FastAPI application, configures explicit-origin CORS and mounts versioned routers under `/v1`. Routers handle HTTP concerns and use dependencies from `app/api/deps.py`; core settings, security, errors and logging are in `app/core/`. SQLAlchemy models are in `app/models/`, metadata imports are maintained in `app/db/base.py`, and sessions/engines are in `app/db/session.py`. Tenant-scoped database access belongs in repositories/services rather than being duplicated ad hoc in route handlers.

PostgreSQL stores tenant, user, authentication, invite, document, chunk and chat metadata. Alembic migrations in `apps/api/app/db/migrations/versions/` are the source of the deployed schema. Keep model metadata and migrations synchronized; verify with `alembic check`.

Document ingestion is intended to follow this flow:

```text
authenticated upload -> atomic tenant quota reservation -> local PDF storage
-> FastAPI BackgroundTasks -> page extraction/chunking
-> PostgreSQL chunk text + tenant-filtered Chroma vectors -> ready document
```

Files are stored under `<UPLOAD_DIR>/<tenant_id>/<document_id>.pdf`; the original filename is display metadata, not a storage path. Startup recovery must handle documents left in `processing`, because `BackgroundTasks` does not survive a process restart.

### Retrieval and answer generation

The intended query pipeline in `ai/` is:

```text
question -> query variants -> tenant-filtered dense and BM25 retrieval
-> reciprocal-rank fusion -> cross-encoder reranking
-> relevance guardrail -> Groq answer generation -> citations
```

PostgreSQL chunk text supports sparse retrieval and citation metadata. Chroma is a single persistent collection, not one collection per tenant; tenant filtering is mandatory on every operation. If no source passes the relevance threshold, the API must refuse without making an LLM call.

The API runs as one Uvicorn process because the local Chroma `PersistentClient` is not process-safe for multiple writers. Do not introduce multiple workers, Docker, Redis or a separate task queue without revisiting [docs/DECISIONS.md](docs/DECISIONS.md).

### Frontend flow

The web app is a Vite SPA using React Router. The API client in `apps/web/src/lib/` sends credentials for the refresh cookie and keeps the short-lived access token in memory; after a 401 it makes one refresh attempt, serialized across tabs when Web Locks are available. Tenant identity is never selected by a frontend input. Keep user-visible strings in the project's Vietnamese string convention and preserve the existing light-mode design tokens and responsive app shell.

## API contract and documentation

Before changing endpoint behavior, check [docs/api-contract.md](docs/api-contract.md), especially authentication cookies/JWT claims, document quota/status behavior, chat user privacy and admin-only member operations. Check [docs/tenancy-and-privacy.md](docs/tenancy-and-privacy.md) for mandatory isolation tests and [docs/DECISIONS.md](docs/DECISIONS.md) for decisions that should not be silently replaced.

When completing a planned work item, update the corresponding short report under `docs/reports/` with objectives, implementation, evidence, measured results, unresolved risks and next decisions.

## Constraints for changes

- Keep changes minimal and localized; do not rewrite all of `src/` or unrelated existing work.
- Preserve the locked stack and read the installed/versioned package configuration before relying on framework APIs.
- Do not use third-party branding, content or assets.
- Keep tenant identity server-derived and never expose another tenant's data.
- Before reporting completion, run the relevant Ruff/pytest checks and frontend lint/typecheck/build checks, and report their actual results.
- Do not commit or push unless explicitly requested.
