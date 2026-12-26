import { apiRequest } from "./auth";
import { formatSize } from "./format";
import type { ChatMessage, ChatSession, Citation, DocChunk, DocItem, DocType, Invite, Member, Role } from "./types";

interface DocumentPayload {
  id: string;
  filename: string;
  size_bytes: number;
  status: "processing" | "ready" | "failed";
  error_message: string | null;
  doc_type: DocType | null;
  chunk_method: DocType | null;
  created_at: string;
}

interface DocumentsPayload {
  items: DocumentPayload[];
  quota: {
    document_count: number;
    max_documents: number;
    storage_used_bytes: number;
    storage_quota_bytes: number;
    max_file_bytes: number;
  };
}

function docItem(item: DocumentPayload): DocItem {
  return {
    id: item.id,
    name: item.filename,
    sizeText: formatSize(item.size_bytes),
    uploadDate: new Date(item.created_at).toLocaleDateString("vi-VN"),
    status: item.status === "ready" ? "Ready" : item.status === "failed" ? "Failed" : "Processing",
    errorMessage: item.error_message,
    docType: item.doc_type,
    chunkMethod: item.chunk_method,
  };
}
export async function backendDocuments(): Promise<{ items: DocItem[]; quota: DocumentsPayload["quota"] }> {
  const payload = await apiRequest<DocumentsPayload>("/v1/documents");
  return { items: payload.items.map(docItem), quota: payload.quota };
}

export async function backendUploadDocument(file: File, docType: DocType | null): Promise<DocItem> {
  const body = new FormData();
  body.append("file", file);
  if (docType) body.append("doc_type", docType);
  return docItem(await apiRequest<DocumentPayload>("/v1/documents", { method: "POST", body }));
}

export async function backendSetDocumentType(id: string, docType: DocType | null): Promise<DocItem> {
  return docItem(await apiRequest<DocumentPayload>(`/v1/documents/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ doc_type: docType }),
  }));
}

export async function backendDeleteDocument(id: string): Promise<void> {
  await apiRequest<void>(`/v1/documents/${id}`, { method: "DELETE" });
}

export async function backendDocumentChunks(id: string): Promise<DocChunk[]> {
  const payload = await apiRequest<{
    items: Array<{ chunk_index: number; page_number: number | null; section_path: string | null; content: string }>;
  }>(`/v1/documents/${id}/chunks`);
  return payload.items.map((item) => ({
    index: item.chunk_index,
    page: item.page_number,
    section: item.section_path,
    content: item.content,
  }));
}

export async function backendDocumentFile(id: string): Promise<Blob> {
  // The type is fixed here: a blob URL runs with this app's origin, so it must never be HTML.
  return apiRequest(`/v1/documents/${id}/file`, {}, async (response) =>
    new Blob([await response.arrayBuffer()], { type: "application/pdf" }));
}

interface SessionPayload { id: string; title: string }
interface SessionsPayload { items: SessionPayload[] }
type ApiCitation =
  | { document_id: string; filename: string; page_number: number; excerpt: string; chunk_index?: number; section_path?: string }
  | { deleted: true };

interface MessagesPayload {
  items: Array<{ id: string; role: "user" | "assistant"; content: string; sources: ApiCitation[] }>;
}

function citation(value: ApiCitation): Citation {
  if ("deleted" in value) {
    return { docName: "Tài liệu đã bị xóa", page: 0, section: "", excerpt: "", deleted: true };
  }
  return {
    docName: value.filename,
    page: value.page_number,
    section: value.section_path ?? "",
    excerpt: value.excerpt,
    chunkIndex: value.chunk_index,
    document_id: value.document_id,
  };
}

function chatMessage(value: {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: ApiCitation[];
  citations?: ApiCitation[];
}): ChatMessage {
  const citations = (value.citations ?? value.sources ?? []).map(citation);
  return {
    id: value.id,
    role: value.role,
    content: value.content,
    citations,
    // An empty list and has_source: false always go together in the API; saved messages have only the list.
    noSource: value.role === "assistant" && citations.length === 0,
  };
}

/** The title of a conversation until its first question (DEFAULT_TITLE in the API). */
export const NEW_CHAT_TITLE = "Cuộc trò chuyện mới";

/** The conversations that have a question. Their messages are fetched when they are opened. */
export async function backendChatSessions(): Promise<ChatSession[]> {
  const payload = await apiRequest<SessionsPayload>("/v1/chat/sessions");
  const items = await Promise.all(payload.items.map(async ({ id, title }): Promise<ChatSession> => ({
    id,
    title,
    // Only this title can stand for a conversation without a question, unless someone chose it as a name.
    messages: title === NEW_CHAT_TITLE ? await backendChatMessages(id).catch(() => []) : null,
  })));
  return items.filter(({ messages }) => messages?.length !== 0);
}

export async function backendCreateChatSession(): Promise<ChatSession> {
  const item = await apiRequest<SessionPayload>("/v1/chat/sessions", { method: "POST" });
  return { id: item.id, title: item.title, messages: [] };
}

export async function backendRenameChatSession(id: string, title: string): Promise<ChatSession> {
  const item = await apiRequest<SessionPayload>(`/v1/chat/sessions/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  return { id: item.id, title: item.title, messages: [] };
}

export async function backendDeleteChatSession(id: string): Promise<void> {
  await apiRequest<void>(`/v1/chat/sessions/${id}`, { method: "DELETE" });
}

export async function backendChatMessages(id: string): Promise<ChatMessage[]> {
  const payload = await apiRequest<MessagesPayload>(`/v1/chat/sessions/${id}/messages`);
  return payload.items.map(chatMessage);
}

export async function backendSendMessage(id: string, content: string): Promise<ChatMessage> {
  return chatMessage(await apiRequest(`/v1/chat/sessions/${id}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }));
}

export async function backendMembers(): Promise<Member[]> {
  const payload = await apiRequest<{ items: Array<{ id: string; email: string; display_name: string | null; role: Role; is_active: boolean; created_at?: string }> }>("/v1/members");
  return payload.items.map((item) => ({
    id: item.id,
    name: item.display_name?.trim() || item.email,
    email: item.email,
    role: item.role,
    active: item.is_active,
    createdAt: item.created_at ? new Date(item.created_at).toLocaleDateString("vi-VN") : undefined,
  }));
}

export async function backendChangeMemberRole(id: string, role: Role): Promise<Member> {
  const item = await apiRequest<{ id: string; email: string; display_name: string | null; role: Role; is_active: boolean; created_at?: string }>(`/v1/members/${id}/role`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  return {
    id: item.id,
    name: item.display_name?.trim() || item.email,
    email: item.email,
    role: item.role,
    active: item.is_active,
    createdAt: item.created_at ? new Date(item.created_at).toLocaleDateString("vi-VN") : undefined,
  };
}

export async function backendDeactivateMember(id: string): Promise<void> {
  await apiRequest<void>(`/v1/members/${id}`, { method: "DELETE" });
}

export async function backendReactivateMember(id: string): Promise<Member> {
  const item = await apiRequest<{ id: string; email: string; display_name: string | null; role: Role; is_active: boolean; created_at?: string }>(`/v1/members/${id}/reactivate`, { method: "POST" });
  return {
    id: item.id,
    name: item.display_name?.trim() || item.email,
    email: item.email,
    role: item.role,
    active: item.is_active,
    createdAt: item.created_at ? new Date(item.created_at).toLocaleDateString("vi-VN") : undefined,
  };
}

export async function backendInvites(): Promise<Invite[]> {
  const payload = await apiRequest<{
    items: Array<{
      id: string;
      role: Role;
      status: Invite["status"];
      expires_at: string;
      created_at?: string;
      code?: string;
      is_reusable?: boolean;
      use_count?: number;
      code_available?: boolean;
    }>;
  }>("/v1/members/invites");
  return payload.items.map((item) => ({
    id: item.id,
    code: item.code ?? "",
    role: item.role,
    status: item.status,
    expiresAt: new Date(item.expires_at).toLocaleDateString("vi-VN"),
    createdAt: item.created_at ? new Date(item.created_at).toLocaleDateString("vi-VN") : undefined,
    is_reusable: item.is_reusable,
    use_count: item.use_count ?? 0,
    code_available: item.code_available,
  }));
}

export async function backendCreateInvite(role: Role): Promise<Invite> {
  const item = await apiRequest<{
    id: string;
    code: string;
    role: Role;
    status: Invite["status"];
    expires_at: string;
    created_at?: string;
    is_reusable?: boolean;
    use_count?: number;
    code_available?: boolean;
  }>("/v1/members/invites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  return {
    id: item.id,
    code: item.code,
    role: item.role,
    status: item.status,
    expiresAt: new Date(item.expires_at).toLocaleDateString("vi-VN"),
    createdAt: item.created_at ? new Date(item.created_at).toLocaleDateString("vi-VN") : undefined,
    is_reusable: item.is_reusable,
    use_count: item.use_count ?? 0,
    code_available: item.code_available ?? true,
  };
}

export async function backendRevealInviteCode(id: string): Promise<string> {
  const payload = await apiRequest<{ code: string }>(`/v1/members/invites/${id}/code`);
  return payload.code;
}

export async function backendRevokeInvite(id: string): Promise<void> {
  await apiRequest<void>(`/v1/members/invites/${id}`, { method: "DELETE" });
}
