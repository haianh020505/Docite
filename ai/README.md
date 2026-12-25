# AI core

The `docite_ai` package is framework-independent. It uses ChromaDB for dense
vectors and chunk text and requires `tenant_id` on every tenant-scoped operation.

The query flow is:

```text
question -> tenant-filtered dense search -> refuse below the threshold
         -> tenant-filtered BM25 -> RRF -> Groq answer (GROQ_MODEL)
```

A cross-encoder reranker after RRF is planned (Phase 3b).

`tenant_id` is an application security boundary: every Chroma record stores it
in metadata and every query must pass `where={"tenant_id": tenant_id}`.
