# PRODUCT BRIEF: Multi-tenant Document QA System (web app)

## WHAT IT IS
A web app where organizations (tenants) upload PDF documents and ask questions
in a chat interface. Answers use only that tenant's documents and cite filename
and page. One tenant's data must never be visible to another tenant.

This is a course project (Project III). Scope is a complete, working product
with a clear, testable boundary. Technical decisions live in
[docs/DECISIONS.md](docs/DECISIONS.md); API details live in
[docs/api-contract.md](docs/api-contract.md).

Code terminology is locked to `tenant_id` throughout the backend, database,
AI pipeline and frontend types.

## USERS & ROLES
- Admin: uploads and deletes documents, sees quota, creates and revokes invite
  codes, lists members, changes roles and removes members.
- Member: views the document list (read only), asks questions, and views their
  own chat sessions.
- Each user belongs to exactly one tenant.
- Chats are private to the user who created them. Admins cannot read or list
  members' chats.

## ACCOUNT & ACCESS
- An organization registers with: tenant name ("Tên tổ chức"), admin email and
  password. This creates the tenant and its first admin.
- Members join only with an invite code that an admin creates manually and
  shares through an internal channel. The system sends no emails.
- An invite code is single use and expires 7 days after creation.
- A removed member is deactivated, not deleted, and keeps their email reserved.
  An admin reactivates that member. A new invite cannot reuse the email.
- There is no public list of organizations and no search for them.
- Login uses email and password. When the session expires, the user logs in again.

## CORE SCREENS
1. Auth: login; create organization (tenant name, admin email, password);
   join with invite code (invite code, email, password).
2. Documents: PDF drag-and-drop upload (admin), document table (name, size,
   upload date, status), status Processing / Ready / Failed, and quota
   indicator such as `7/20 tài liệu · 64 MB / 200 MB`. Delete (admin).
3. Chat: sessions sidebar (own sessions only), message thread, input, loading
   state, and expandable filename/page citation chips.
4. Members (admin): member list with role and removal; invite codes with
   generate, copy, status and revoke.

## KEY STATES
- Empty documents or chats.
- Upload: Processing, Ready, or Failed with a reason.
- Server restart during processing: the document becomes Failed with the reason
  "Xử lý bị gián đoạn do máy chủ khởi động lại". Its partial data is removed and
  its quota is released. The admin uploads the file again.
- Quota exceeded: 20 MB per file, 20 documents and 200 MB per tenant. Requests
  over the limit are rejected before ingestion (HTTP 413).
- Session expired: redirect to login.
- Invite code invalid, expired or used: show the same message every time,
  "Mã mời không hợp lệ hoặc đã hết hạn."
- No relevant source: strict refusal, no general-knowledge answer.

## ANSWER RULES
- An answer uses only passages from the asking user's tenant.
- Each cited source shows filename and page number.
- When no passage passes the relevance check, the system returns the refusal
  and does not call the language model.

## DESIGN DIRECTION
- Clean, professional B2B tool with calm colors. Light mode.
- Vietnamese UI only. All UI strings are kept in one place.
- Desktop first, responsive down to 375 px. Sidebar navigation on desktop,
  drawer on mobile.
- Design tokens (colors, spacing, radius, shadows) in
  [apps/web/src/index.css](apps/web/src/index.css) are the source of truth.
- Use no third-party branding, copy or assets.

## DONE CRITERIA
1. CI passes: web lint, typecheck and build; API and AI ruff and pytest.
2. Tenant isolation tests pass in CI, including:
   - `test_cross_tenant_retrieval`: tenant A never receives tenant B chunks.
   - `test_cross_tenant_documents`: tenant A cannot list or read tenant B documents.
   - `test_forbidden_role_invite`: a member gets 403 when creating an invite.
   - `test_forbidden_role_remove`: a member gets 403 when removing a member.
   - `test_no_auth_rejected`: protected endpoints return 401 without a valid token.
   - A member cannot read another user's chat session.
3. An offline evaluation runs on at least three simulated tenants with
   different document domains. It reports ROUGE-L, MRR and Recall@k per tenant,
   and the count of cross-tenant chunks retrieved is zero. Target values are set
   after the first measurement. This evaluation does not block CI.
4. The frontend calls the real API. No mock data remains.

## OUT OF SCOPE
Billing, super-admin dashboard, multi-language UI, Docker/containerization,
OpenAI services, general-knowledge fallback answers, multi-region scaling,
admin access to members' chats, email invitations, object storage, and
document replacement.
