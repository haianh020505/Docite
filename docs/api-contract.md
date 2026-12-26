# Docite API contract

All tenant-scoped endpoints derive `tenant_id` from the authenticated Bearer
JWT. Clients MUST NOT send `tenant_id` to select a tenant.

## Conventions

- Auth header: `Authorization: Bearer <access_token>`.
- Access token lifetime: 15 minutes. Refresh token: cookie with `httpOnly`, `Secure`, `SameSite=Lax`, path `/v1/auth`, 7 days. Clients send requests with `credentials: "include"`.
- Timestamps: ISO 8601 UTC. IDs: UUID strings.
- Errors: `{"detail": "message"}`.
- Status codes: 401 missing, invalid or expired token, or a token whose user no
  longer exists or is deactivated; 403 role not allowed; 404 resource missing or
  belonging to another tenant or user; 409 would leave the tenant without an
  active admin, the email is already in use, the document already exists, the
  document is still processing, or a document type change targets a document that
  is not `ready`; 413 quota or file size exceeded; 422 invalid
  input, including a file that is not a PDF; 503 the answer service is
  temporarily unavailable.
- Every authenticated request re-reads the user's `role` and `is_active` from
  PostgreSQL. A demotion or deactivation takes effect on the next request, not
  when the 15-minute access token expires.
- Pagination: `page` and `page_size` on list endpoints where the result can grow.

## Authentication

- `POST /v1/auth/register`: body `{tenant_name, email, password}`. Creates a
  tenant and its admin. Returns 201 with `access_token`, `user` and `tenant`.
  The user payload includes `id`, `email`, `role` and nullable `display_name`.
  The `tenant_name` field is shown in the UI as "Tên tổ chức".
- `POST /v1/auth/register-with-invite`: body `{invite_code, email, password}`.
  Returns 201 with the same shape. The role comes from the invite. A `member`
  code admits any number of people until it expires or is revoked; an `admin`
  code admits exactly one person. Both expire 7 days after creation. The invite
  is claimed with one atomic conditional `UPDATE ... RETURNING`, in the same
  transaction that creates the user. Any invalid
  code returns 400 with the generic message. An email already in use, including
  by a deactivated user, returns 409 with a generic message.
- `POST /v1/auth/login`: body `{email, password}`. Returns 200 with the same
  shape. Wrong credentials, or a deactivated user, return 401 with the same
  generic message.
- `POST /v1/auth/refresh`: no body; reads the refresh cookie. Rotates the token
  and returns a new access token. Reuse of a rotated token returns 401 and
  revokes all refresh tokens of that user. A deactivated user gets 401.
- `POST /v1/auth/logout`: revokes the refresh token in the cookie. Returns 204.
- `GET /v1/auth/me`: returns the current `user` (id, email, role,
  nullable `display_name`) and `tenant` (id, name).
- `PATCH /v1/auth/profile`: authenticated users may send
  `{display_name}` to update their own display name. The value may be null to
  clear it, or a trimmed non-empty string up to 100 characters. The response
  returns the updated `user` and `tenant`; the user is resolved from the JWT
  subject and cannot be selected by the client.
- `POST /v1/auth/change-password`: authenticated users send
  `{current_password, new_password, confirm_password}`. The current password
  must match and the new password must equal its confirmation. On success, all
  active refresh tokens are revoked and the client must log in again.
- `POST /v1/auth/forgot-password`: body `{email}`. Always returns the same
  generic success message, including when the account does not exist or SMTP
  delivery is unavailable. Reset links are one-time use and expire after
  `PASSWORD_RESET_TOKEN_MINUTES` (30 minutes by default); only the token hash
  is stored.
- `GET /v1/auth/reset-password/verify?token=...`: validates a reset link.
- `POST /v1/auth/reset-password`: body `{token, password}`. Changes the
  password, consumes the token, revokes all active refresh tokens, and does not
  automatically log the user in. SMTP uses `SMTP_HOST`, `SMTP_PORT`,
  `SMTP_USERNAME`, `SMTP_PASSWORD` and `SMTP_SENDER`.

Rate limiting for password-reset requests is a pre-production requirement and
remains outside this minimal implementation.

## Documents

- `GET /v1/documents`: list documents of the current tenant. Any role. Response:
  `{items, quota}`, where `quota` holds `document_count`, `max_documents`,
  `storage_used_bytes`, `storage_quota_bytes` and `max_file_bytes`.
- `POST /v1/documents`: admin only. Multipart field `file` (PDF) and optional
  field `doc_type` (`legal` | `report` | `slides` | `general`); absent means the type is
  detected automatically. Any other `doc_type` returns 422
  `Loại tài liệu không hợp lệ.` before any file or quota work. Quota is
  reserved atomically before ingestion. Returns 201 with status `processing`.
  Returns 413 when the file is over 20 MB or the tenant quota would be exceeded,
  and 422 when the name does not end in `.pdf` or the content does not start
  with the `%PDF-` signature. Identical content already in the tenant returns
  409, unless that document is `failed`: then the failed row is replaced by the
  new upload.
- `GET /v1/documents/{document_id}`: any role. Current tenant only.
- `GET /v1/documents/{document_id}/chunks`: any role. The document's stored text
  in reading order: `{items: [{chunk_index, page_number, section_path, content}]}`,
  where `page_number` and `section_path` may be `null`. Another tenant's or an
  unknown id returns 404. A document that is not `ready` returns 409
  `Tài liệu chưa sẵn sàng để đọc.`.
- `GET /v1/documents/{document_id}/file`: any role. The original PDF as
  `application/pdf`, `Content-Disposition: inline`, `Cache-Control: private,
  no-store` and `X-Content-Type-Options: nosniff`. Another tenant's or an unknown
  id returns 404, and so does a file missing on disk.
- `PATCH /v1/documents/{document_id}`: admin only (403 otherwise). JSON body
  `{"doc_type": "legal" | "report" | "slides" | "general" | null}`; `null` returns the
  document to automatic detection. A missing key or any other value returns 422
  `Loại tài liệu không hợp lệ.`. Another tenant's or an unknown id returns 404.
  Only a `ready` document can change type; otherwise 409
  `Chỉ đổi được loại của tài liệu đã sẵn sàng.`. The same value returns 200 and
  changes nothing.
  Otherwise the value is saved, `chunker_version` is cleared and the document is
  re-chunked and re-embedded in the background with the type stored on the row
  when the task runs. Returns 200 with the document payload. The document stays
  `ready` but is **not searchable** while it is re-ingested (its vectors are
  deleted first; about the ingest time of the file). A re-ingest that fails or is
  cut by a restart leaves `chunker_version` empty, so
  `scripts/reingest_all.py` retries it.
- `DELETE /v1/documents/{document_id}`: admin only. Deletes the row and its
  chunks, then the vectors and file, and releases quota. Returns 204. Returns
  409 while the document is `processing`.

Document payloads (list items, upload, get, PATCH) include `id`, `filename`,
`size_bytes`, `status`, `error_message`, `page_count`, `chunk_count`,
`doc_type` (the admin override, `null` = automatic), `chunk_method` (the type the
last successful ingest applied, `null` until then), `created_at` and `updated_at`.

Document statuses: `processing`, `ready`, `failed`. A `failed` document includes
a Vietnamese `error_message`; its chunks, vectors and file are removed and its
quota is released when it fails, so deleting it later releases nothing again.
Documents left `processing` by a server restart become `failed` at startup.
Defaults: 20 documents per tenant, 20 MB per file, 200 MB total.

## Chat

Every chat endpoint returns only the current user's sessions. Another user's
session returns 404, even in the same tenant.

- `GET /v1/chat/sessions`: list the current user's sessions, most recently updated
  first (a question or a rename).
- `POST /v1/chat/sessions`: create a session, titled `Cuộc trò chuyện mới`.
  Returns 201. Its first question (up to 200 characters) becomes the title. Later
  questions do not change it, and a renamed session keeps its name.
- `PATCH /v1/chat/sessions/{session_id}`: body `{title}`; trims and validates a
  non-empty title up to 200 characters, marks it manually renamed, and returns
  the updated session. A session owned by another user returns 404.
- `DELETE /v1/chat/sessions/{session_id}`: permanently deletes the current
  user's session and its messages. Returns 204; another user's session returns
  404.
- `GET /v1/chat/sessions/{session_id}/messages`: list messages of one session.
  A stored citation whose document was later deleted is `{"deleted": true}`
  (no filename, page or excerpt).
- `POST /v1/chat/sessions/{session_id}/messages`: body `{content}`. Retrieves
  with the mandatory tenant filter, searching only the tenant's `ready`
  documents, and returns the assistant message:
  `{id, role, content, has_source, citations}`. Each citation holds
  `document_id`, `filename`, `page_number`, `excerpt` (the whole passage),
  `chunk_index` and `section_path` (empty when there is none). `content` marks its
  sources as `[[n]]`, numbered from 1 in order of first appearance:
  `citations[n-1]` is the source of `[[n]]`, and only cited passages are returned.
  Single brackets such as `[1]` are ordinary text. If the answer has no valid
  number, every passage sent to the LLM is returned. Messages saved before this
  format have no `[[n]]`, no `chunk_index` or `section_path`, and an `excerpt` of at
  most 240 characters. A document deleted while the answer was being written is
  `{"deleted": true}` in `citations`. If no passage
  reaches the reranker's relevance threshold, `has_source` is false, `citations` is
  empty, and no LLM call is made; a question of several clauses, or any question
  while the reranker is unavailable, is never refused this way. The response is the same, after an LLM call, when the model only
  says that it found nothing; a partial answer keeps its citations. If retrieval
  or generation fails, returns 503 with a retryable Vietnamese message and stores
  nothing.

## Members (admin only)

- `GET /v1/members`: list members of the current tenant, including deactivated
  ones (`is_active` false), so an admin can reactivate them. Each member includes
  nullable `display_name`, also returned after role changes and reactivation.
- `PATCH /v1/members/{member_id}/role`: body `{role}` (`admin` or `member`).
  Returns 409 if the change would leave the tenant without an admin.
- `DELETE /v1/members/{member_id}`: deactivates the user and revokes their
  refresh tokens. Returns 204. Returns 409 for the last active admin. The
  admin rows are locked with `SELECT ... FOR UPDATE` in a fixed order (by `id`)
  so two concurrent changes cannot leave the tenant without an admin.
- `POST /v1/members/{member_id}/reactivate`: sets `is_active` to true. The
  member keeps their email and password and must log in again. Returns 200 with
  the member. Returns 200 unchanged if the member is already active.
- `POST /v1/members/invites`: body `{role}` (default `member`). Returns 201 with
  `{id, code, role, status, expires_at, is_reusable, use_count}`.
- `GET /v1/members/invites`: list invite codes of the current tenant with status
  (`active`, `used`, `expired`, `revoked`).
- `DELETE /v1/members/invites/{invite_id}`: revokes an invite. Returns 204.
