# AI core

The `docite_ai` package is framework-independent. It uses ChromaDB for dense
vectors and chunk text and requires `tenant_id` on every tenant-scoped operation.

The query flow is:

```text
question -> tenant-filtered dense search + tenant-filtered BM25 -> RRF
         -> cross-encoder reranking -> refuse below the threshold
         -> Groq answer (GROQ_MODEL)
```

The reranker is downloaded (119 MB) on the first question. If it fails, the RRF order is used and
nothing is refused.

`tenant_id` is an application security boundary: every Chroma record stores it
in metadata and every query must pass `where={"tenant_id": tenant_id}`.
