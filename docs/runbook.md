# docs/runbook.md — Operational Runbook

## Starting Services (Local Dev)

### 1. Database (PostgreSQL native)

Đảm bảo PostgreSQL 16 đang chạy và database `docite` đã được tạo.
Xem hướng dẫn chi tiết: [`infra/README.md`](../infra/README.md)

```powershell
# Kiểm tra PostgreSQL đang chạy (Windows Services)
Get-Service -Name postgresql*
```

### 2. API Backend
```powershell
cd apps/api
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e "../../ai[dev]" -e ".[dev]"
# Copy and edit env:
Copy-Item .env.example .env
uvicorn app.main:app --reload
# → http://localhost:8000/docs
```

### 3. Frontend
```powershell
cd apps/web
npm install
npm run dev
# → http://localhost:5173
```

## Running Tests

```powershell
# API tests
cd apps/api; pytest -v   # INVITE_ENCRYPTION_KEY and DATABASE_URL must be set in .env

# AI tests
cd ai; pytest -v

# Frontend lint + typecheck
cd apps/web; npm run lint; npx tsc --noEmit -p tsconfig.app.json

# Evaluations
cd evals; python run_eval.py --label smoke --tenant eval-t1 --limit 5   # xem evals/README.md
```

## Database Migrations

```powershell
cd apps/api
# Generate new migration:
alembic revision --autogenerate -m "describe change"
# Apply:
alembic upgrade head
# Rollback one step:
alembic downgrade -1
```

## Re-ingest sau khi đổi embedder hoặc chunker

Script chỉ chọn tài liệu theo `AI_CONFIG.chunker_version`: các tài liệu `ready` có
`documents.chunker_version` cũ hơn (hoặc NULL) được ingest lại. Khi đổi embedder (đổi
`AI_CONFIG.chroma_collection`) phải tăng `chunker_version` cùng lúc, nếu không script báo 0 tài liệu
và tài liệu cũ mất vector. Trước khi ingest lại xong,
những tài liệu đó không có vector trong collection mới, nên chat sẽ không tìm thấy nguồn từ chúng.

```powershell
# 1. Dừng API: Chroma PersistentClient chỉ cho phép một tiến trình ghi.
cd apps/api
.venv\Scripts\Activate.ps1
# 2. Cập nhật schema (cột documents.chunker_version):
python -m alembic upgrade head
# 3. Xem số tài liệu sẽ được ingest lại (chỉ đọc):
python scripts/reingest_all.py --dry-run
# 4. Ingest lại (có thể giới hạn một tenant bằng --tenant-id <uuid>):
python scripts/reingest_all.py
# 5. Khởi động lại API.
uvicorn app.main:app --reload
```

Script trả exit code 1 nếu có tài liệu lỗi. Tài liệu lỗi vẫn ở trạng thái `ready`, giữ chunk cũ và
được chọn lại ở lần chạy sau.

Collection cũ không bị xóa tự động và vẫn chứa text chunk của các tài liệu đã bị xóa sau khi đổi
embedder (xóa tài liệu chỉ dọn collection hiện tại). Khi `--dry-run` báo 0 và chat đã được kiểm tra,
dừng API rồi xóa collection cũ:

```powershell
# 6. Xóa collection cũ (không hoàn tác được; CHROMA_DIR giống của API):
python -c "import chromadb; chromadb.PersistentClient(path='<CHROMA_DIR>').delete_collection('docite_chunks')"
```

## Mô hình chạy trên máy

- Câu hỏi đầu tiên sau khi cài tải reranker 119 MB từ Hugging Face. Trước buổi demo, hãy hỏi thử một câu để
  mô hình được tải sẵn.
- FastEmbed lưu mô hình trong thư mục tạm của hệ điều hành. Dọn thư mục tạm thì phải tải lại. Đặt
  `FASTEMBED_CACHE_PATH` để lưu ở chỗ khác.
- API cần khoảng 1,4 GB RAM sau câu hỏi đầu tiên, trong đó reranker khoảng 500 MB.
- Không tới được Hugging Face và chưa có mô hình trên máy: câu hỏi đầu tiên chờ 18–45 giây rồi vẫn được trả lời
  nếu Groq hoạt động. Trong 5 phút sau đó, các câu khác không chờ và không bị từ chối trước khi gọi mô hình.
  Log có dòng `reranking failed; using the fused order`.
- Reranker xử lý lần lượt từng câu, khoảng 1–2 giây mỗi câu. Bốn người hỏi cùng lúc thì người cuối chờ khoảng
  7 giây trước khi mô hình bắt đầu viết.

## Common Issues

| Issue | Fix |
|-------|-----|
| `asyncpg` can't connect | Kiểm tra PostgreSQL Service đang chạy; đúng `DATABASE_URL` trong `.env` |
| `ruff` errors in CI | Run `ruff check --fix .` locally first |
| Build warning about `__dirname` | Use `import.meta.dirname` (already fixed in `vite.config.ts`) |
