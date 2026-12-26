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
 Chunk --> Pg[PostgreSQL chunk text for the document reader]
 Chroma --> Ready[Document ready]
 Pg --> Ready
```

## Query

```mermaid
flowchart TD
 Q[User question] --> Dense[Chroma dense search: where tenant_id]
 Dense --> Sparse[BM25 over the tenant's chunk text in Chroma]
 Sparse --> RRF[Reciprocal Rank Fusion, best 8 passages]
 RRF --> Rerank[Cross-encoder scores each passage with the question]
 Rerank --> Guard{Best score below -2.4 and the question is one clause?}
 Guard -->|Yes, without an LLM call| Refuse[Strict no-source response]
 Guard -->|No, best 5 passages| Groq[Groq, model from GROQ_MODEL]
 RRF -.->|Reranker failed: nothing is refused| Groq
 Groq -->|Only says it found nothing| Refuse
 Groq -->|Answers| Cite[Answer + document/page citations]
```

## Storage boundary

PostgreSQL stores application metadata and chunk text. ChromaDB stores vectors and
the same chunk text, from which each tenant's BM25 index is built in memory.
Original PDFs are stored in the configured local upload directory. Docker,
pgvector and OpenAI clients are intentionally not part of this project.
