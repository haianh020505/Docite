import type { Page, Request } from "@playwright/test";

/** "offline" drops the connection. */
export type Reply = { status?: number; json?: unknown } | "offline";
export type Handler = Reply | ((request: Request) => Reply | Promise<Reply>);

export const ACCOUNT = {
  user: { id: "user-1", email: "admin@example.com", role: "admin", display_name: null },
  tenant: { id: "tenant-1", name: "Công ty Kiểm Thử" },
};

export const MEMBER = { ...ACCOUNT, user: { ...ACCOUNT.user, email: "member@example.com", role: "member" } };

export function document(overrides: Record<string, unknown> = {}) {
  return {
    id: "doc-1",
    filename: "quy-che.pdf",
    size_bytes: 1_048_576,
    status: "ready",
    error_message: null,
    doc_type: null,
    chunk_method: "general",
    created_at: "2026-12-24T03:00:00Z",
    ...overrides,
  };
}

export function documentList(...items: Array<ReturnType<typeof document>>) {
  return {
    items,
    quota: {
      document_count: items.length,
      max_documents: 20,
      storage_used_bytes: items.reduce((total, item) => total + item.size_bytes, 0),
      storage_quota_bytes: 200 * 1024 * 1024,
      max_file_bytes: 20 * 1024 * 1024,
    },
  };
}

export function message(overrides: Record<string, unknown> = {}) {
  return {
    id: "message-1",
    role: "assistant",
    content: "Câu trả lời.",
    sources: [],
    created_at: "2026-12-24T03:00:00Z",
    ...overrides,
  };
}

export function member(overrides: Record<string, unknown> = {}) {
  return { ...ACCOUNT.user, is_active: true, created_at: "2026-12-24T03:00:00Z", ...overrides };
}

export function invite(overrides: Record<string, unknown> = {}) {
  return {
    id: "invite-1",
    role: "member",
    status: "active",
    expires_at: "2026-12-31T03:00:00Z",
    created_at: "2026-12-24T03:00:00Z",
    is_reusable: true,
    use_count: 0,
    code_available: true,
    ...overrides,
  };
}

/** A reply that waits for release(). */
export function held(reply: Reply) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  return { handler: async () => { await gate; return reply; }, release };
}

const DEFAULTS: Record<string, Handler> = {
  "POST /v1/auth/refresh": { json: { access_token: "token" } },
  "GET /v1/auth/me": { json: ACCOUNT },
  "GET /v1/documents": { json: documentList() },
  "GET /v1/chat/sessions": { json: { items: [] } },
  "GET /v1/members": { json: { items: [] } },
  "GET /v1/members/invites": { json: { items: [] } },
};

/** Answers every API call in the browser. Keys look like "PATCH /v1/chat/sessions/:id". */
export async function mockApi(page: Page, handlers: Record<string, Handler> = {}): Promise<void> {
  const routes = Object.entries({ ...DEFAULTS, ...handlers }).map(([key, handler]) => ({
    pattern: new RegExp(`^${key.replaceAll(":id", "[^/]+")}$`),
    handler,
  }));
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    const handler: Handler = routes.find(({ pattern }) => pattern.test(key))?.handler
      ?? { status: 501, json: { detail: `unmocked ${key}` } };
    const reply = typeof handler === "function" ? await handler(request) : handler;
    if (reply === "offline") return route.abort("internetdisconnected");
    return route.fulfill(reply);
  });
}
