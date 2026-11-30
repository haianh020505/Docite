# AI core

The `docite_ai` package is framework-independent. It uses ChromaDB for dense
vectors and requires `tenant_id` on every tenant-scoped operation.

The intended query flow is:

```text
question -> multi-query variants -> tenant-filtered dense + BM25
          -> RRF -> cross-encoder rerank -> strict guardrail -> Groq/Llama answer
```

`tenant_id` is an application security boundary: every Chroma record stores it
in metadata and every query must pass `where={"tenant_id": tenant_id}`.
