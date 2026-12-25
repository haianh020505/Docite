# Multi-tenancy & privacy rules

## Core rule
Every tenant-scoped repository, service and AI vector-store operation MUST
receive `tenant_id` as a required argument with no default. It must originate
only from the authenticated JWT dependency (`get_tenant_id`), never from a
request body, query parameter or path parameter.

## Storage isolation
- PostgreSQL rows carry a non-null `tenant_id` foreign key.
- ChromaDB records carry `tenant_id` metadata.
- Every Chroma query MUST include `where={"tenant_id": tenant_id}`.
- The BM25 index is built per tenant from a Chroma read with the same `tenant_id`
  filter. It lives only in the API's memory and is dropped whenever that tenant's
  vectors are written or deleted, so a deleted document cannot be found through it.
- File paths are generated from UUIDs below `<UPLOAD_DIR>/<tenant_id>/`; the
  original filename is display metadata only.
- File downloads require authentication and tenant ownership checks. Any member
  of the tenant, not only an admin, may read a document's text and open its
  original PDF.
- Answers search only the tenant's `ready` documents (`document_id $in`
  together with the `tenant_id` filter).
- Deleting a document removes its excerpts and filenames from every member's
  chat history in that tenant: stored citations become `{"deleted": true}`,
  including those of an answer being written during the delete.
  Answer text is kept as written.

## Required security tests
- `test_cross_tenant_retrieval` (`ai/tests/test_pipeline_document_scope.py`): tenant A
  never receives tenant B chunks, through vector search or BM25.
- `test_cross_tenant_documents`: tenant A cannot list tenant B documents.
- `test_forbidden_role_invite`: member receives 403 for invite.
- `test_forbidden_role_remove`: member receives 403 for member removal.
- `test_other_tenant_gets_404` (`chunks`, `file`): tenant A gets 404 for the text
  and the original PDF of tenant B's document.
- `test_no_auth_rejected`: protected endpoints return 401 without JWT.
