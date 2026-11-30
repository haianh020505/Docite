# Document lifecycle integrity implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Retrieval never returns chunks of a document that is not `ready`; vectors left behind by a failed delete are removed; deleting a document redacts its citations in every stored chat message.

**Architecture:** PostgreSQL is the source of truth and Chroma is only an index. The chat endpoint reads the tenant's `ready` document IDs and passes them into the Chroma `where` filter together with `tenant_id`. API startup removes Chroma vectors whose document is not `ready`, one tenant at a time. Document delete rewrites matching `messages.sources` entries to `{"deleted": true}` in the same transaction as the row delete.

**Tech Stack:** FastAPI, SQLAlchemy 2 async (PostgreSQL JSONB), ChromaDB `PersistentClient`, React 19 + TypeScript.

**Spec:** Decisions agreed in the 2026-11-12 chunking discussion: option (b) citation redaction, and fixes 1 (orphan vectors) and 2 (vectors visible before `ready`). No separate spec file.

## Global Constraints

- Every vector-store operation takes a required, non-empty `tenant_id`; a document filter is added to the tenant filter, never used instead of it.
- `tenant_id` comes only from the JWT dependency (`TenantId`), never from the request.
- Redacted citation entry is exactly `{"deleted": true}`; the UI label is exactly `Tài liệu đã bị xoá`.
- Answer text (`messages.content`) is not modified by redaction.
- No new dependencies, no migration (JSONB shape change only), one Uvicorn process.
- Do not commit; the user has not requested commits. Preserve unrelated uncommitted work.

## Review Focus

1. A tenant with zero `ready` documents asks a question: refusal without calling Chroma or Groq (Task 1 test `test_answer_without_ready_documents_refuses_without_search`).
2. A cited document is deleted while other chat sessions in the same tenant cite it: those messages are redacted too, and other tenants' messages are untouched (Task 3 test `test_delete_redacts_citations_across_sessions_in_tenant_only`).
3. A message citing two documents, one deleted: order is kept and only the deleted entry changes (Task 3, same test).
4. Old messages already stored with `{"deleted": true}` must render, not crash the chat page (Task 5 lint/build plus the manual check).
5. Startup sweep with Chroma unavailable must not stop the API from starting (Task 4 test `test_sweep_failure_does_not_block_startup`).

---

### Task 1: Document-scoped vector search in `ai/`

**Files:**
- Modify: `ai/src/docite_ai/vectorstore/base.py`
- Modify: `ai/src/docite_ai/vectorstore/chromadb.py`
- Modify: `ai/src/docite_ai/pipeline.py`
- Test: `ai/tests/test_vectorstore.py`, `ai/tests/test_pipeline_document_scope.py` (create)

**Interfaces:**
- Produces: `VectorStore.search(self, query_embedding: list[float], tenant_id: str, top_k: int, document_ids: list[str]) -> list[RetrievedChunk]`
- Produces: `VectorStore.list_document_ids(self, tenant_id: str) -> set[str]`
- Produces: `pipeline.answer_question(question: str, tenant_id: str, document_ids: list[str]) -> Answer`
- Produces: `pipeline.list_document_vector_ids(tenant_id: str) -> set[str]`

- [ ] **Step 1: Write failing tests in `ai/tests/test_vectorstore.py`**
  - Update `test_search_always_passes_tenant_filter`: call `store.search([0.1, 0.2], "tenant-a", 5, ["document-1", "document-2"])` and assert `collection.query_call["where"] == {"$and": [{"tenant_id": "tenant-a"}, {"document_id": {"$in": ["document-1", "document-2"]}}]}`.
  - Add `test_search_with_no_documents_skips_query`: `await store.search([0.1], "tenant-a", 5, [])` returns `[]` and `collection.query_call is None`.
  - Add `test_list_document_ids_is_tenant_scoped`: give `FakeCollection` a `get(**kwargs)` that records kwargs and returns `{"metadatas": [{"document_id": "d1"}, {"document_id": "d1"}, {"document_id": "d2"}]}`. Assert the result is `{"d1", "d2"}` and the recorded call has `where == {"tenant_id": "tenant-a"}` and `include == ["metadatas"]`.
  - Extend `test_vector_operations_require_tenant` with `search([0.1], "", 5, ["d1"])` and `list_document_ids("")`, both raising `ValueError("tenant_id is required")`.

- [ ] **Step 2: Write failing test `ai/tests/test_pipeline_document_scope.py`**
  - `test_answer_without_ready_documents_refuses_without_search`: monkeypatch `pipeline._vector_store.search` and `pipeline._embedder.embed` with fakes that record calls. `await pipeline.answer_question("Câu hỏi?", "tenant-a", [])` returns `has_source is False` and `citations == []`, and neither fake was called.
  - `test_answer_passes_document_ids_to_search`: the fake `search` records its arguments and returns `[]`. After `answer_question("Câu hỏi?", "tenant-a", ["d1"])`, the recorded `document_ids == ["d1"]` and the recorded `tenant_id == "tenant-a"`.

- [ ] **Step 3: Run tests to verify they fail**

  Run (from `ai/`): `pytest tests/test_vectorstore.py tests/test_pipeline_document_scope.py -v`
  Expected: FAIL (`search()` takes 4 positional arguments; `list_document_ids` missing).

- [ ] **Step 4: Implement**
  - `base.py`: add `document_ids` to the abstract `search`, with docstring "Return only chunks of tenant_id whose document_id is in document_ids". Add abstract `list_document_ids(tenant_id)`.
  - `chromadb.py`, `search`: check the tenant first, return `[]` when `document_ids` is empty, otherwise use the `$and` filter from Step 1.
  - `chromadb.py`, `list_document_ids`: `self.collection.get(where={"tenant_id": tenant_id}, include=["metadatas"])`, then return a set of `metadata["document_id"]`. Add a comment: `# shortcut: loads all of one tenant's vector metadata at once; page with limit/offset when a tenant exceeds ~100k chunks.`
  - `pipeline.py`: `answer_question` gains `document_ids`. If it is empty, return the existing refusal `Answer` before embedding. Otherwise pass it to `_vector_store.search`. Add `async def list_document_vector_ids(tenant_id: str) -> set[str]` delegating to the store.

- [ ] **Step 5: Run tests to verify they pass**

  Run: `pytest tests/ -v` and `ruff check src/ tests/`
  Expected: all PASS, no Ruff errors.

### Task 2: Chat searches only `ready` documents

**Files:**
- Modify: `apps/api/app/repositories/documents.py`
- Modify: `apps/api/app/api/v1/chat.py:155-158`
- Test: `apps/api/tests/integration/test_document_delete.py`

**Interfaces:**
- Consumes: `pipeline.answer_question(question, tenant_id, document_ids)` (Task 1)
- Produces: `list_ready_document_ids(session: AsyncSession, tenant_id: uuid.UUID) -> list[str]` in `app/repositories/documents.py`

- [ ] **Step 1: Write failing test `test_chat_searches_only_ready_documents`**
  - Upload three documents with `upload()`. Mark one `ready` with `mark_ready()`. Set the second to `status="failed"` and leave the third `processing`.
  - Monkeypatch `pipeline.answer_question` with a fake that records `(question, tenant_id, document_ids)` and returns `Answer(text="ok", citations=[], has_source=False)`.
  - POST a message. Assert status 200, recorded `tenant_id == tenant_id`, and recorded `document_ids == [ready_id]`.

- [ ] **Step 2: Run to verify it fails**

  Run (from `apps/api/`): `pytest tests/integration/test_document_delete.py::test_chat_searches_only_ready_documents -v -m integration`
  Expected: FAIL (the fake receives 2 arguments).

- [ ] **Step 3: Implement**
  - `list_ready_document_ids`: `select(Document.id).where(Document.tenant_id == tenant_id, Document.status == "ready")`, returning `str` IDs.
  - `chat.py`: call it with the request `session` and `tenant_id`, then `await answer_question(content, str(tenant_id), document_ids)`. Keep the existing 503 handling.

- [ ] **Step 4: Run to verify it passes**

  Run: `pytest tests/integration/test_document_delete.py -v -m integration`
  Expected: all PASS, including the existing `test_chat_answer_failure_returns_retryable_503`.

### Task 3: Redact citations when a document is deleted

**Files:**
- Modify: `apps/api/app/repositories/documents.py`
- Modify: `apps/api/app/api/v1/documents.py:158-161`
- Test: `apps/api/tests/integration/test_document_delete.py`

**Interfaces:**
- Produces: `redact_document_citations(session: AsyncSession, tenant_id: uuid.UUID, document_id: uuid.UUID) -> int` (number of messages changed; the caller commits)
- Produces: the JSONB entry `{"deleted": true}` that Task 5 renders

- [ ] **Step 1: Write failing test `test_delete_redacts_citations_across_sessions_in_tenant_only`**
  - Setup: two documents A and B (both `ready`) in the test tenant, and two chat sessions of the owner. The redaction query filters by tenant only and has no user filter, so two sessions stand in for two users. Register a second tenant through `/v1/auth/register` for the cross-tenant check, and add its ID to the cleanup list.
  - Insert messages directly through `factory`:
    - m1 (session 1) with sources `[cite(A, page 1), cite(B, page 2)]`
    - m2 (session 2) with sources `[cite(A, page 3)]`
    - m3 (session 1) with sources `[cite(B, page 4)]`
    - m4 (other tenant's session) with sources `[cite(A, page 5)]`, a forged collision using the same ID string

    Here `cite(doc, page)` is `{"document_id": str(doc), "filename": "x.pdf", "page_number": page, "excerpt": "secret"}`.
  - DELETE document A, expect 204.
  - Assert:
    - m1.sources `== [{"deleted": True}, cite(B, 2)]`
    - m2.sources `== [{"deleted": True}]`
    - m3 unchanged
    - m4 unchanged
    - every message's `content` unchanged

- [ ] **Step 2: Write failing test `test_failed_redaction_keeps_document`**
  - Monkeypatch `documents_repo.redact_document_citations` to raise `RuntimeError`.
  - The DELETE raises `RuntimeError` (the test client propagates it, as in `test_failed_upload_commit_removes_written_file`).
  - The document row still exists and no vector delete was recorded.

- [ ] **Step 3: Run to verify they fail**

  Run: `pytest tests/integration/test_document_delete.py -k redact -v -m integration`
  Expected: FAIL (sources unchanged).

- [ ] **Step 4: Implement**
  - `redact_document_citations`: select `Message` where `Message.tenant_id == tenant_id` and `Message.sources.contains([{"document_id": str(document_id)}])` (JSONB `@>`). For each row, assign a new list that replaces matching entries with `{"deleted": True}` and keeps the order. Assigning a new list is enough for SQLAlchemy to detect the change; do not mutate in place.
  - `documents.py` delete handler: `await redact_document_citations(session, tenant_id, document.id)` before `session.delete(document)`, inside the same transaction.
  - Add the comment `# shortcut: no GIN index on messages.sources; add one if tenant message volume makes delete slow.`

- [ ] **Step 5: Run to verify they pass**

  Run: `pytest tests/integration/test_document_delete.py -v -m integration`
  Expected: all PASS.

### Task 4: Startup sweep of orphan vectors

**Files:**
- Modify: `apps/api/app/workers/ingest_document.py`
- Modify: `apps/api/app/main.py:20`
- Test: `apps/api/tests/integration/test_ingestion_lifecycle.py`

**Interfaces:**
- Consumes: `pipeline.list_document_vector_ids(tenant_id)` (Task 1), `pipeline.delete_document_vectors(document_id, tenant_id)`
- Produces: `sweep_orphan_vectors() -> int` in `app/workers/ingest_document.py` (number of documents whose vectors were removed)

- [ ] **Step 1: Write failing test `test_sweep_removes_vectors_of_non_ready_documents`**
  - Use the fixture tenant. Create a document marked `ready` (`ready_id`) and a `failed` one (`failed_id`).
  - Monkeypatch `worker.list_document_vector_ids` to return `{ready_id, failed_id, ghost_id}` for the fixture tenant and `set()` for any other tenant.
  - Monkeypatch `worker.delete_document_vectors` to record `(document_id, tenant_id)`.
  - `await worker.sweep_orphan_vectors()`. Assert the recorded set `== {(failed_id, str(tenant)), (ghost_id, str(tenant))}` and the return value is at least 2.

- [ ] **Step 2: Write failing test `test_sweep_failure_does_not_block_startup`**
  - Make `worker.list_document_vector_ids` raise `RuntimeError`.
  - `await worker.sweep_orphan_vectors()` returns without raising.

- [ ] **Step 3: Run to verify they fail**

  Run: `pytest tests/integration/test_ingestion_lifecycle.py -k sweep -v -m integration`
  Expected: FAIL (`sweep_orphan_vectors` missing).

- [ ] **Step 4: Implement**
  - `from docite_ai.pipeline import delete_document_vectors, list_document_vector_ids` in the worker module.
  - `sweep_orphan_vectors`:
    - Read all tenant IDs, then, per tenant, the set of `ready` document IDs. Both use `AsyncSessionLocal`.
    - For each tenant, `list_document_vector_ids(str(tenant_id))`, then delete each ID that is not ready with `delete_document_vectors(document_id, str(tenant_id))`.
    - Wrap each tenant in `try/except Exception` with `logger.exception`, so one failure neither stops the sweep nor blocks startup.
    - Docstring: system-level sweep over all tenants; each Chroma call is scoped to one tenant.
  - `main.py` lifespan: `await sweep_orphan_vectors()` right after `recover_interrupted_documents()`. Recovery must run first because it fails `processing` documents and deletes their vectors.

- [ ] **Step 5: Run to verify they pass**

  Run: `pytest tests/integration/test_ingestion_lifecycle.py -v -m integration` and `pytest tests/unit -v`
  Expected: all PASS.

### Task 5: Render citations and the deleted state in the web app

**Files:**
- Modify: `apps/web/src/lib/types.ts` (`Citation`)
- Modify: `apps/web/src/lib/backendApi.ts:51-71` (`MessagesPayload`, `chatMessage`)
- Modify: `apps/web/src/components/CitationChip.tsx`

**Interfaces:**
- Consumes: API citation `{document_id, filename, page_number, excerpt}` or `{deleted: true}` (Task 3)
- Produces: `Citation` gains `deleted?: boolean`

Existing bug fixed here: `chatMessage` passes the raw API object as `Citation`, so `docName` and `page` are `undefined`.

- [ ] **Step 1: Implement**
  - In `backendApi.ts`, type API citations as `ApiCitation = { document_id: string; filename: string; page_number: number; excerpt: string } | { deleted: true }`. Map the first one to `Citation`:
    - deleted entry → `{ docName: "Tài liệu đã bị xoá", page: 0, section: "", excerpt: "", deleted: true }`
    - otherwise → `docName: filename`, `page: page_number`, `section: ""`, `excerpt`, `document_id`
  - `CitationChip.tsx`: when `citation.deleted`, render a non-interactive muted chip with the text `Tài liệu đã bị xoá`. No page, no expand button, no excerpt panel.
  - `MessageBubble.tsx` copy text: when `citation.deleted`, append `(Nguồn: Tài liệu đã bị xoá)`.

- [ ] **Step 2: Verify**

  Run (from `apps/web/`): `npm run lint` then `npm run build`
  Expected: both succeed with no errors.

- [ ] **Step 3: Manual check**

  With the API running, ask a question about an uploaded document, delete that document as admin, then reload the chat. The old answer shows `Tài liệu đã bị xoá` and no excerpt. A citation of a document that still exists shows `filename · Trang N`.

### Task 6: Docs and full verification

**Files:**
- Modify: `docs/api-contract.md:109-111`, `docs/DECISIONS.md`, `docs/tenancy-and-privacy.md`, `docs/reports/week-4-6-system-hardening.md`

- [ ] **Step 1: Update docs**
  - `docs/api-contract.md`: a stored citation may be `{"deleted": true}` after its document is deleted, and answers search only `ready` documents.
  - `docs/DECISIONS.md`: add three rows:
    - retrieval restricted to `ready` documents via `document_id $in`
    - startup orphan-vector sweep after recovery
    - citation redaction on delete (answer text kept)
  - `docs/tenancy-and-privacy.md`: deleting a document removes its excerpts from every member's chat history in that tenant.
  - Report: objective, implementation, test evidence and the remaining risks listed below.

- [ ] **Step 2: Full verification**

  Run, from `ai/`: `pytest tests/ -v`; `ruff check src/ tests/`
  Run, from `apps/api/`: `pytest tests/ -v`; `pytest tests/integration/ -v -m integration`; `ruff check .`; `ruff format --check .`
  Run, from `apps/web/`: `npm run lint`; `npm run build`
  Expected: all pass. Report the actual output counts.

## Known limits (accepted, record in the report)

- A delete committed between `list_ready_document_ids` and the Chroma query can still yield one answer citing the just-deleted document, stored unredacted. The window is milliseconds; a fix would re-check cited IDs before saving the message.
- Answer text may paraphrase the deleted document; only excerpts and filenames are redacted.
- The sweep reads tenant IDs from PostgreSQL, so vectors of a tenant row that no longer exists are not swept (no tenant-delete feature exists today).
