export type Role = "admin" | "member";
export type DocStatus = "Processing" | "Ready" | "Failed";
export type DocType = "legal" | "report" | "slides" | "general";

export interface Session {
  user_id: string;
  display_name: string | null;
  tenant_id: string;
  tenantName: string;
  email: string;
  role: Role;
}

export interface DocItem {
  id: string;
  tenant_id?: string;
  name: string;
  sizeText: string;
  uploadDate: string;
  status: DocStatus;
  errorMessage?: string | null;
  docType: DocType | null;
  chunkMethod: DocType | null;
}

export interface Citation {
  docName: string;
  page: number;
  section: string;
  excerpt: string;
  chunkIndex?: number;
  document_id?: string | null;
  filename?: string;
  page_number?: number;
  deleted?: boolean;
}

export interface DocChunk {
  index: number;
  page: number | null;
  section: string | null;
  content: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** citations[n - 1] is the source of [[n]] in content. */
  citations?: Citation[];
  noSource?: boolean;
}

export interface ChatSession {
  id: string;
  tenant_id?: string;
  title: string;
  messages: ChatMessage[];
}

export interface Invite {
  id: string;
  tenant_id?: string;
  code?: string;
  role: Role;
  status: "active" | "revoked" | "used" | "expired";
  expiresAt: string;
  createdAt?: string;
  is_reusable?: boolean;
  use_count?: number;
  code_available?: boolean;
}

export interface Member {
  id: string;
  tenant_id?: string;
  name: string;
  email: string;
  role: Role;
  active?: boolean;
  createdAt?: string;
}
