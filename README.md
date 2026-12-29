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

```powershell
# PostgreSQL: create database `docite` and user `docite` locally
cd apps/api
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e . -e ../../ai
Copy-Item .env.example .env
# set GROQ_API_KEY, SECRET_KEY and INVITE_ENCRYPTION_KEY in .env; these print a secret and an invite key:
python -c "import secrets; print(secrets.token_urlsafe(32))"
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
alembic upgrade head
uvicorn app.main:app --reload

# In another terminal
cd apps/web
npm install
npm run dev
```

Uploaded files go under `UPLOAD_DIR`; Chroma vectors go under `CHROMA_DIR`.
No pgvector extension is required.
