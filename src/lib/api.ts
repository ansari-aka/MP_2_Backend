import type {
  ActivityLogItem,
  AuthUser,
  ImportLeadRow,
  ImportLeadsResult,
  Lead,
  LeadComment,
  LeadPayload,
  LeadStatus,
  PipelineReport,
  SalesAgent,
  SetupStatus,
  Tag,
  UserRole,
} from "../types";

const BASE = "/api";

const AUTH_TOKEN_KEY = "anvaya_auth_token";

function readStoredToken(): string | null {
  try {
    return typeof window !== "undefined"
      ? window.localStorage.getItem(AUTH_TOKEN_KEY)
      : null;
  } catch {
    return null;
  }
}

let authToken: string | null = readStoredToken();
let onUnauthorized: (() => void) | null = null;

export const setAuthToken = (token: string | null) => {
  authToken = token;
  try {
    if (typeof window !== "undefined") {
      if (token) {
        window.localStorage.setItem(AUTH_TOKEN_KEY, token);
      } else {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
      }
    }
  } catch {
    // Ignore storage errors in restricted browser contexts
  }
};

export const getAuthToken = () => authToken;

export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/register")) {
      onUnauthorized?.();
    }
    const message =
      (data &&
      typeof data === "object" &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : null) || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function rawApiCall(
  method: string,
  path: string,
  body?: string
): Promise<{ status: number; statusText: string; elapsedMs: number; body: unknown }> {
  const headers: Record<string, string> = {};
  if (body && ["POST", "PUT", "PATCH"].includes(method)) {
    headers["Content-Type"] = "application/json";
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const start = performance.now();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    ...(body && ["POST", "PUT", "PATCH"].includes(method) ? { body } : {}),
  });
  const elapsedMs = Math.round(performance.now() - start);
  const parsed = await res.json().catch(() => null);
  return {
    status: res.status,
    statusText: res.statusText,
    elapsedMs,
    body: parsed,
  };
}

export const api = {
  // Setup & Auth
  getSetupStatus: () => request<SetupStatus>("/auth/setup-status"),
  reconnectDb: () =>
    request<{ configured: boolean; connected: boolean; error: string | null }>(
      "/db/reconnect",
      { method: "POST" }
    ),
  register: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMe: () => request<{ user: AuthUser }>("/auth/me"),
  getUsers: () => request<AuthUser[]>("/auth/users"),
  createUser: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }) =>
    request<AuthUser>("/auth/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateUserRole: (userId: string, role: UserRole) =>
    request<AuthUser>(`/auth/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  deleteUser: (userId: string) =>
    request<{ deleted: boolean; _id: string }>(`/auth/users/${userId}`, {
      method: "DELETE",
    }),

  // Leads
  getLeads: (params?: URLSearchParams | Record<string, string>) => {
    const qs =
      params instanceof URLSearchParams
        ? params.toString()
        : params
        ? new URLSearchParams(
            Object.entries(params).filter(([, v]) => Boolean(v))
          ).toString()
        : "";
    return request<Lead[]>(`/leads${qs ? `?${qs}` : ""}`);
  },
  getLead: (leadId: string) => request<Lead>(`/leads/${leadId}`),
  createLead: (payload: LeadPayload) =>
    request<Lead>("/leads", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateLead: (leadId: string, payload: Partial<LeadPayload>) =>
    request<Lead>(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteLead: (leadId: string) =>
    request<Lead>(`/leads/${leadId}`, {
      method: "DELETE",
    }),
  bulkUpdateLeadStatus: (leadIds: string[], status: LeadStatus) =>
    request<{ updatedCount: number; status: LeadStatus }>("/leads/bulk-status", {
      method: "POST",
      body: JSON.stringify({ leadIds, status }),
    }),
  importLeads: (leads: ImportLeadRow[]) =>
    request<ImportLeadsResult>("/leads/import", {
      method: "POST",
      body: JSON.stringify({ leads }),
    }),

  // Sales Agents
  getAgents: () => request<SalesAgent[]>("/agents"),
  createAgent: (payload: { name: string; email: string }) =>
    request<SalesAgent>("/agents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteAgent: (agentId: string) =>
    request<SalesAgent>(`/agents/${agentId}`, {
      method: "DELETE",
    }),

  // Comments
  getComments: (leadId: string) =>
    request<LeadComment[]>(`/leads/${leadId}/comments`),
  createComment: (
    leadId: string,
    payload: { author: string; commentText: string }
  ) =>
    request<LeadComment>(`/leads/${leadId}/comments`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteComment: (leadId: string, commentId: string) =>
    request<{ deleted: boolean; _id: string }>(
      `/leads/${leadId}/comments/${commentId}`,
      { method: "DELETE" }
    ),

  // Tags
  getTags: () => request<Tag[]>("/tags"),
  createTag: (name: string) =>
    request<Tag>("/tags", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  // Activity Log
  getActivity: (params?: {
    entityType?: string;
    action?: string;
    leadId?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.entityType) qs.set("entityType", params.entityType);
    if (params?.action) qs.set("action", params.action);
    if (params?.leadId) qs.set("leadId", params.leadId);
    if (params?.limit) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return request<ActivityLogItem[]>(`/activity${q ? `?${q}` : ""}`);
  },
  getLeadActivity: (leadId: string) =>
    request<ActivityLogItem[]>(`/leads/${leadId}/activity`),

  // Reports
  getLastWeekReport: () => request<Lead[]>("/report/last-week"),
  getPipelineReport: (params?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    const q = qs.toString();
    return request<PipelineReport>(`/report/pipeline${q ? `?${q}` : ""}`);
  },
};
