# Docite

**Multi-tenant Document QA SaaS** — users upload PDFs to their tenant and ask
questions answered only from that tenant's documents, with file/page citations.

## Locked Project III stack

- FastAPI + native PostgreSQL 16 for application metadata
- ChromaDB `PersistentClient`, one collection, mandatory `tenant_id` metadata filter
- FastEmbed local multilingual embeddings (no OpenAI embedding cost)
- BM25 + dense retrieval merged with RRF, then a local multilingual cross-encoder that orders the
  passages and refuses about half of the questions the documents do not cover
- Groq API for grounded answer generation, model from `GROQ_MODEL`
- React + Tailwind frontend
- Native development only: Python virtualenv, PostgreSQL and Node; no Docker

## Quick start

You need PostgreSQL 16, Node 22 or later and Python 3.12 or later. Run `python --version` first: an
older `python` ends with "requires a different Python". Then call a newer one by its full path in the
`venv` line, such as `& "$env:LOCALAPPDATA\Programs\Python\Python313\python.exe" -m venv .venv`.

```powershell
# PostgreSQL: create the user and the database with the SQL in infra/README.md
cd apps/api
python -m venv .venv
.venv\Scripts\Activate.ps1
# [dev] adds pytest and Ruff. Do this before the first start: the API creates storage/, and pip
# then refuses to install this folder again.
pip install -e "../../ai[dev]" -e ".[dev]"
Copy-Item .env.example .env
# set GROQ_API_KEY, SECRET_KEY and INVITE_ENCRYPTION_KEY in .env; these print a secret and an invite key:
python -c "import secrets; print(secrets.token_urlsafe(32))"
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
alembic upgrade head
uvicorn app.main:app --reload
# → http://localhost:8000/docs

# In another terminal
cd apps/web
npm ci
npm run dev
# → http://localhost:5173
```

- Models are downloaded from Hugging Face on first use: the embedder (about 480 MB) at the first start, the reranker
  (119 MB) at the first question. Both take a while; later starts use the local copies.
- Without `GROQ_API_KEY` everything works except answers: the chat says "Hệ thống trả lời đang bận".
  A free key comes from <https://console.groq.com/keys>.

## Tests

With the API environment active, after `alembic upgrade head`:

```powershell
cd apps/api; pytest tests/; ruff check .     # needs INVITE_ENCRYPTION_KEY and the database in .env
cd ../../ai; pytest tests/; ruff check src/
cd ../evals; python -m pytest tests/; ruff check .
```

In `apps/web`: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm test`, `npm run build`,
and `npm run test:e2e` after `npx playwright install chromium`.

The API tests use the database in `.env` and delete only what they create. Do not run them while the
API is processing a document. The quality evaluation is described in [evals/README.md](evals/README.md).

Uploaded files go under `UPLOAD_DIR`; Chroma vectors go under `CHROMA_DIR`.
No pgvector extension is required.
