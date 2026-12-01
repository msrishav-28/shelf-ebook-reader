import type { Annotation, Locator } from "@/domain";
import type { CircleMember, CircleRole, SyncAnnotationRecord, SyncUser, SyncWork } from "./types";

function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    if (typeof window !== "undefined") return window.location.origin;
    throw new Error("Enter a sync server URL.");
  }
  const url = new URL(trimmed);
  return url.origin;
}

async function apiFetch<T>(
  serverUrl: string,
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {},
): Promise<T> {
  const base = normalizeServerUrl(serverUrl);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.token) {
    headers["Authorization"] = `Bearer ${opts.token}`;
  }
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${base}${path}`, {
    method: opts.method ?? "GET",
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });

  const payload = (await response.json().catch(() => null)) as
    ({ error?: string; message?: string } & T) | null;

  if (!response.ok) {
    throw new Error(payload?.message || `Sync request failed (HTTP ${response.status}).`);
  }

  return (payload ?? {}) as T;
}

export async function bootstrapCircle(input: {
  serverUrl: string;
  displayName: string;
  color: string;
}): Promise<{ token: string; user: SyncUser & { role: CircleRole } }> {
  return apiFetch(input.serverUrl, "/v1/bootstrap", {
    method: "POST",
    body: { displayName: input.displayName, color: input.color },
  });
}

export async function acceptCircleInvite(input: {
  serverUrl: string;
  code: string;
  displayName: string;
  color: string;
}): Promise<{ token: string; user: SyncUser & { role: CircleRole } }> {
  return apiFetch(input.serverUrl, "/v1/invites/accept", {
    method: "POST",
    body: { code: input.code, displayName: input.displayName, color: input.color },
  });
}

export async function fetchCircleMe(
  serverUrl: string,
  token: string,
): Promise<{ user: CircleMember; role: CircleRole; members: CircleMember[] }> {
  return apiFetch(serverUrl, "/v1/me", { token });
}

export async function createCircleInvite(input: {
  serverUrl: string;
  token: string;
  role: "member" | "viewer";
  expiresInHours: number;
}): Promise<{ code: string; url: string; expiresAt: string; role: "member" | "viewer" }> {
  return apiFetch(input.serverUrl, "/v1/invites", {
    method: "POST",
    token: input.token,
    body: { role: input.role, expiresInHours: input.expiresInHours },
  });
}

export async function kickCircleMember(
  serverUrl: string,
  token: string,
  userId: string,
): Promise<void> {
  await apiFetch(serverUrl, `/v1/members/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    token,
  });
}

export async function pushWorkMetadata(
  serverUrl: string,
  token: string,
  work: {
    id: string;
    title: string;
    sortTitle: string;
    authors: string[];
    tags: string[];
    renditionId: string;
    renditionKind: string;
    renditionLabel: string;
  },
): Promise<{ work: SyncWork }> {
  return apiFetch(serverUrl, "/v1/works", {
    method: "POST",
    token,
    body: work,
  });
}

export async function shareWorkWithMember(
  serverUrl: string,
  token: string,
  workId: string,
  userId: string,
  role: "member" | "viewer",
): Promise<void> {
  await apiFetch(serverUrl, `/v1/works/${encodeURIComponent(workId)}/share`, {
    method: "POST",
    token,
    body: { userId, role },
  });
}

export async function unshareWorkFromMember(
  serverUrl: string,
  token: string,
  workId: string,
  userId: string,
): Promise<void> {
  await apiFetch(
    serverUrl,
    `/v1/works/${encodeURIComponent(workId)}/share/${encodeURIComponent(userId)}`,
    { method: "DELETE", token },
  );
}

export async function pushSyncLocation(
  serverUrl: string,
  token: string,
  payload: {
    renditionId: string;
    workId: string;
    locator: Locator;
    updatedAt: string;
    deviceId: string;
  },
): Promise<{ saved: boolean; discarded: boolean }> {
  return apiFetch(serverUrl, "/v1/locations", {
    method: "PUT",
    token,
    body: payload,
  });
}

export async function pushSyncAnnotation(
  serverUrl: string,
  token: string,
  annotation: Annotation,
): Promise<void> {
  await apiFetch(serverUrl, "/v1/annotations", {
    method: "PUT",
    token,
    body: annotation,
  });
}

export async function fetchWorkAnnotations(
  serverUrl: string,
  token: string,
  workId: string,
  since?: string,
): Promise<SyncAnnotationRecord[]> {
  const qs = since ? `?since=${encodeURIComponent(since)}` : "";
  const res = await apiFetch<{ annotations: SyncAnnotationRecord[] }>(
    serverUrl,
    `/v1/works/${encodeURIComponent(workId)}/annotations${qs}`,
    { token },
  );
  return res.annotations;
}
