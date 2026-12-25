# Docite System Architecture

Docite serves multiple independent tenants. Every tenant-owned PostgreSQL row
and every ChromaDB record carries `tenant_id`; the value comes only from the
verified JWT session, never from request input.

## Ingestion

```mermaid
flowchart TD
 Upload[POST /v1/documents] --> Quota[Atomic tenant quota check]
 Quota --> Store[StorageService: local uploads/<tenant_id>/<document_id>.pdf]
 Store --> Worker[FastAPI BackgroundTasks]
 Worker --> Extract[PyMuPDF page extraction]
 Extract --> Chunk[Chapter/page-aware chunks]
 Chunk --> Embed[FastEmbed local embeddings]
 Embed --> Chroma[ChromaDB single collection + tenant_id metadata]
 Chunk --> Pg[PostgreSQL chunk text for BM25/citations]
 Chroma --> Ready[Document ready]
 Pg --> Ready
```

## Query

```mermaid
flowchart TD
 Q[User question] --> MQ[3-5 multi-query variants]
 MQ --> Dense[Chroma dense search: where tenant_id]
 MQ --> Sparse[BM25 over current tenant chunks]
 Dense --> RRF[Reciprocal Rank Fusion]
 Sparse --> RRF
 RRF --> Rerank[Cross-encoder reranking]
 Rerank --> Guard{Relevant source?}
 Guard -->|No, without an LLM call| Refuse[Strict no-source response]
 Guard -->|Yes| Groq[Groq gpt-oss-120b]
 Groq -->|Only says it found nothing| Refuse
 Groq -->|Answers| Cite[Answer + document/page citations]
```

## Storage boundary

PostgreSQL stores application metadata and chunk text. ChromaDB stores vectors.
Original PDFs are stored in the configured local upload directory. Docker,
pgvector and OpenAI clients are intentionally not part of this project.
