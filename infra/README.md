# infra — Native local development

Docite intentionally does not use Docker for Project III.

Install PostgreSQL 16 natively, create a database named `docite`, and configure
`apps/api/.env`. ChromaDB and uploaded PDFs are stored under the local paths
configured by `UPLOAD_DIR` and `CHROMA_DIR`; they are not stored in PostgreSQL.

Run this as the PostgreSQL administrator, in pgAdmin or after `psql -U postgres`:

```sql
CREATE USER docite WITH PASSWORD 'docite';
CREATE DATABASE docite OWNER docite;
```

No pgvector extension is required. PostgreSQL stores tenant metadata, document
metadata, chunk text, chat sessions and messages; ChromaDB stores embeddings.
