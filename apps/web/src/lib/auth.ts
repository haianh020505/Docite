import type { Role, Session } from "./types";

const BASE = import.meta.env.VITE_API_BASE_URL ?? `http://${window.location.hostname}:8000`;
const REFRESH_PATH = "/v1/auth/refresh";
export const AUTH_SESSION_CHANGED_EVENT = "docite-auth-session-changed";

/** Router state that /auth reads. */
export type AuthState = { message?: string; from?: string; signedOut?: true } | null;

let accessToken: string | null = null;
let session: Session | null = null;
let refreshPromise: Promise<string | null> | null = null;

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface AuthPayload {
  access_token: string;
  user: { id: string; email: string; role: Role; display_name: string | null };
  tenant: { id: string; name: string };
}

function toSession(payload: AuthPayload): Session {
  return {
    user_id: payload.user.id,
    display_name: payload.user.display_name,
    tenant_id: payload.tenant.id,
    tenantName: payload.tenant.name,
    email: payload.user.email,
    role: payload.user.role,
  };
}

async function readJson<T>(response: Response): Promise<T> {
  return response.status === 204 ? (undefined as T) : response.json();
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  read: (response: Response) => Promise<T> = readJson,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    // FastAPI's own validation errors carry a list here, not a sentence.
    const detail = typeof body?.detail === "string" ? body.detail : "Máy chủ gặp lỗi. Vui lòng thử lại.";
    throw new ApiError(response.status, detail);
  }
  return read(response);
}

async function refresh(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  const run = async (): Promise<string | null> => {
    try {
      const payload = await request<{ access_token: string }>(REFRESH_PATH, { method: "POST" });
      accessToken = payload.access_token;
      return accessToken;
    } catch (error) {
      // Only a 401 ends the session: a dropped connection or a server error must not sign anyone out.
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      const expired = session !== null;
      accessToken = null;
      session = null;
      if (expired) window.dispatchEvent(new Event(AUTH_SESSION_CHANGED_EVENT));
      return null;
    }
  };

  const locks = navigator.locks;
  refreshPromise = locks
    ? locks.request("docite-auth-refresh", run)
    : run();
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  read?: (response: Response) => Promise<T>,
): Promise<T> {
  try {
    return await request<T>(path, init, read);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    if (!(await refresh())) throw error;
    return request<T>(path, init, read);
  }
}

export function apiErrorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Không thể kết nối máy chủ.";
}

export async function requestPasswordReset(email: string): Promise<void> {
  await request<{ message: string }>("/v1/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

export async function verifyPasswordResetOtp(email: string, otp: string): Promise<string> {
  const payload = await request<{ recovery_proof: string }>("/v1/auth/forgot-password/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, otp }),
  });
  return payload.recovery_proof;
}

export async function resetPassword(recoveryProof: string, password: string): Promise<void> {
  await request<{ message: string }>("/v1/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recovery_proof: recoveryProof, password }),
  });
}

export async function updateProfile(displayName: string | null): Promise<Session> {
  const payload = await apiRequest<AuthPayload>("/v1/auth/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ display_name: displayName }),
  });
  session = toSession({ ...payload, access_token: accessToken ?? "" });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_SESSION_CHANGED_EVENT));
  }
  return session;
}

export async function requestChangePasswordOtp(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  await apiRequest<{ message: string }>("/v1/auth/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    }),
  });
}

export async function verifyChangePasswordOtp(otp: string): Promise<string> {
  const payload = await apiRequest<{ recovery_proof: string }>("/v1/auth/change-password/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ otp }),
  });
  return payload.recovery_proof;
}

export async function completeChangePassword(recoveryProof: string, newPassword: string): Promise<void> {
  await apiRequest<{ message: string }>("/v1/auth/change-password/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recovery_proof: recoveryProof, new_password: newPassword }),
  });
  accessToken = null;
  session = null;
}

export async function login(email: string, password: string): Promise<Session> {
  const payload = await request<AuthPayload>("/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  accessToken = payload.access_token;
  session = toSession(payload);
  return session;
}

export async function registerTenant(
  tenantName: string,
  email: string,
  password: string,
): Promise<Session> {
  const payload = await request<AuthPayload>("/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tenant_name: tenantName, email, password }),
  });
  accessToken = payload.access_token;
  session = toSession(payload);
  return session;
}

export async function registerWithInvite(
  inviteCode: string,
  email: string,
  password: string,
): Promise<Session> {
  const payload = await request<AuthPayload>("/v1/auth/register-with-invite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invite_code: inviteCode, email, password }),
  });
  accessToken = payload.access_token;
  session = toSession(payload);
  return session;
}

/** null: nobody is signed in. Throws when the server could not be asked. */
export async function restoreSession(): Promise<Session | null> {
  if (session) return session;
  try {
    if (!(await refresh())) return null;
    const payload = await request<AuthPayload>("/v1/auth/me");
    session = toSession({ ...payload, access_token: accessToken ?? "" });
    return session;
  } catch (error) {
    accessToken = null;
    session = null;
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function getSession(): Session | null {
  return session;
}

/** False when the server did not end the session: its cookie still opens the account on this device. */
export async function logout(): Promise<boolean> {
  try {
    await request<void>("/v1/auth/logout", { method: "POST" });
    return true;
  } catch (error) {
    console.warn("Logout request failed:", error);
    return false;
  } finally {
    accessToken = null;
    session = null;
  }
}
