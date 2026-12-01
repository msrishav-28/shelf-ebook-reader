import { z } from "zod";
import type { Locator } from "@/domain";
import { getSyncStore, type SyncStore } from "./store";
import {
  MAX_ASSET_BYTES,
  MAX_CIRCLE_MEMBERS,
  MAX_CIRCLE_QUOTA_BYTES,
  type CircleMember,
  type SyncAnnotationRecord,
  type SyncLocation,
  type SyncWork,
} from "./types";

const colorRegex = /^#[0-9a-fA-F]{6}$/;

const bootstrapSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  color: z.string().regex(colorRegex),
});

const createInviteSchema = z.object({
  expiresInHours: z.number().int().min(1).max(168).default(48),
  role: z.enum(["member", "viewer"]).default("member"),
});

const acceptInviteSchema = z.object({
  code: z.string().trim().min(4).max(64),
  displayName: z.string().trim().min(1).max(60),
  color: z.string().regex(colorRegex),
});

const upsertWorkSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(300),
  sortTitle: z.string().min(1).max(300),
  authors: z.array(z.string().max(120)).max(20).default([]),
  tags: z.array(z.string().max(60)).max(50).default([]),
  renditionId: z.string().min(1).max(128),
  renditionKind: z.string().min(1).max(60),
  renditionLabel: z.string().min(1).max(300),
});

const shareWorkSchema = z.object({
  userId: z.string().min(1).max(128),
  role: z.enum(["member", "viewer"]),
});

const rectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
});

const locatorSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pdf_page"), page: z.number().int().min(1) }),
  z.object({
    type: z.literal("pdf_text"),
    page: z.number().int().min(1),
    rects: z.array(rectSchema).max(200),
    selectedText: z.string().max(5000).optional(),
  }),
  z.object({
    type: z.literal("epub_cfi"),
    cfi: z.string().min(1).max(2000),
    selectedText: z.string().max(5000).optional(),
  }),
  z.object({
    type: z.literal("image_page"),
    chapterId: z.string().max(200).optional(),
    page: z.number().int().min(1),
  }),
  z.object({
    type: z.literal("image_region"),
    chapterId: z.string().max(200).optional(),
    page: z.number().int().min(1),
    rect: rectSchema,
  }),
]);

const putLocationSchema = z.object({
  renditionId: z.string().min(1).max(128),
  workId: z.string().min(1).max(128),
  locator: locatorSchema,
  updatedAt: z.string().min(1),
  deviceId: z.string().min(1).max(128),
});

const putAnnotationSchema = z.object({
  id: z.string().min(1).max(128),
  workId: z.string().min(1).max(128),
  renditionId: z.string().min(1).max(128),
  kind: z.enum(["highlight", "note", "voice", "image"]),
  locator: locatorSchema,
  body: z.string().max(10_000).optional(),
  color: z.string().regex(colorRegex).optional(),
  mediaAssetId: z.string().max(128).optional(),
  visibility: z.enum(["private", "circle"]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().optional(),
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function apiError(status: number, error: string, message: string): Response {
  return json(status, { error, message });
}

async function hashToken(rawToken: string): Promise<string> {
  const bytes = new TextEncoder().encode(rawToken);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateInviteCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

async function requireAuth(request: Request, store: SyncStore): Promise<CircleMember | Response> {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    return apiError(401, "unauth", "Sign in or accept an invite to access this circle.");
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return apiError(401, "unauth", "Missing access token.");
  }
  const tokenHash = await hashToken(token);
  const user = store.getUserByTokenHash(tokenHash);
  if (!user) {
    return apiError(401, "unauth", "Your session is invalid or has been revoked.");
  }
  return user;
}

async function parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T | Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return apiError(400, "bad_request", "Request body must be valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return apiError(400, "bad_request", "Request data is missing or invalid.");
  }
  return parsed.data;
}

function toDomainLocator(loc: z.infer<typeof locatorSchema>): Locator {
  if (loc.type === "epub_cfi") {
    return {
      type: "epub_cfi",
      cfi: loc.cfi,
      ...(loc.selectedText !== undefined ? { selectedText: loc.selectedText } : {}),
    };
  }
  if (loc.type === "pdf_text") {
    return {
      type: "pdf_text",
      page: loc.page,
      rects: loc.rects,
      ...(loc.selectedText !== undefined ? { selectedText: loc.selectedText } : {}),
    };
  }
  if (loc.type === "image_page") {
    return {
      type: "image_page",
      page: loc.page,
      ...(loc.chapterId !== undefined ? { chapterId: loc.chapterId } : {}),
    };
  }
  if (loc.type === "image_region") {
    return {
      type: "image_region",
      page: loc.page,
      rect: loc.rect,
      ...(loc.chapterId !== undefined ? { chapterId: loc.chapterId } : {}),
    };
  }
  return loc;
}

export async function handleSyncRequest(
  request: Request,
  store: SyncStore = getSyncStore(),
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Bootstrap first owner (only allowed when zero users exist)
  if (method === "POST" && path === "/v1/bootstrap") {
    if (store.countUsers() > 0) {
      return apiError(
        403,
        "forbidden",
        "This circle already has an owner. Ask the owner for an invite link.",
      );
    }
    const body = await parseJsonBody(request, bootstrapSchema);
    if (body instanceof Response) return body;

    const user = {
      id: crypto.randomUUID(),
      displayName: body.displayName,
      color: body.color,
      createdAt: new Date().toISOString(),
    };
    const token = generateToken();
    const tokenHash = await hashToken(token);
    store.createUserWithToken({ user, role: "owner", tokenHash });
    return json(201, { token, user: { ...user, role: "owner" } });
  }

  // Accept invite
  if (method === "POST" && path === "/v1/invites/accept") {
    const body = await parseJsonBody(request, acceptInviteSchema);
    if (body instanceof Response) return body;

    if (store.countUsers() >= MAX_CIRCLE_MEMBERS) {
      return apiError(
        403,
        "quota",
        `This circle has reached its limit of ${MAX_CIRCLE_MEMBERS} members.`,
      );
    }

    const invite = store.getInvite(body.code.toUpperCase());
    if (!invite) {
      return apiError(404, "not_found", "Invite code not found.");
    }
    if (invite.usedBy) {
      return apiError(410, "gone", "This invite has already been used.");
    }
    if (invite.expiresAt < new Date().toISOString()) {
      return apiError(410, "gone", "This invite has expired.");
    }

    const user = {
      id: crypto.randomUUID(),
      displayName: body.displayName,
      color: body.color,
      createdAt: new Date().toISOString(),
    };
    const token = generateToken();
    const tokenHash = await hashToken(token);
    store.createUserWithToken({ user, role: invite.role, tokenHash });
    store.markInviteUsed(invite.code, user.id);

    return json(201, { token, user: { ...user, role: invite.role } });
  }

  // All remaining /v1/* routes require authentication
  const caller = await requireAuth(request, store);
  if (caller instanceof Response) return caller;

  // Profile
  if (method === "GET" && path === "/v1/me") {
    return json(200, {
      user: caller,
      role: caller.role,
      members: store.listMembers(),
    });
  }

  // Create invite (owner only)
  if (method === "POST" && path === "/v1/invites") {
    if (caller.role !== "owner") {
      return apiError(403, "forbidden", "Only the circle owner can create invite links.");
    }
    if (store.countUsers() >= MAX_CIRCLE_MEMBERS) {
      return apiError(
        403,
        "quota",
        `This circle already has the maximum of ${MAX_CIRCLE_MEMBERS} members.`,
      );
    }
    const body = await parseJsonBody(request, createInviteSchema);
    if (body instanceof Response) return body;

    const expiresInHours = body.expiresInHours ?? 48;
    const role = body.role ?? "member";
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresInHours * 3600 * 1000).toISOString();
    const code = generateInviteCode();

    store.createInvite({
      code,
      role,
      createdBy: caller.id,
      expiresAt,
      createdAt: now.toISOString(),
    });

    return json(201, {
      code,
      role,
      expiresAt,
      url: `${url.origin}/circle?invite=${code}`,
    });
  }

  // Kick member (owner only)
  const memberMatch = path.match(/^\/v1\/members\/([^/]+)$/);
  if (method === "DELETE" && memberMatch) {
    if (caller.role !== "owner") {
      return apiError(403, "forbidden", "Only the circle owner can remove members.");
    }
    const targetUserId = decodeURIComponent(memberMatch[1] ?? "");
    if (targetUserId === caller.id) {
      return apiError(400, "bad_request", "The circle owner cannot remove themselves.");
    }
    const removed = store.revokeUser(targetUserId);
    if (!removed) {
      return apiError(404, "not_found", "Member not found.");
    }
    return json(200, { removed: true });
  }

  // List works shared with caller
  if (method === "GET" && path === "/v1/works") {
    return json(200, { works: store.listWorksForUser(caller.id) });
  }

  // Upsert work metadata (non-viewer only; never file bytes)
  if (method === "POST" && path === "/v1/works") {
    if (caller.role === "viewer") {
      return apiError(403, "forbidden", "Viewers cannot add or edit works.");
    }
    const body = await parseJsonBody(request, upsertWorkSchema);
    if (body instanceof Response) return body;

    const now = new Date().toISOString();
    const existing = store.getWork(body.id);
    const work: SyncWork = {
      id: body.id,
      title: body.title,
      sortTitle: body.sortTitle,
      authors: body.authors ?? [],
      tags: body.tags ?? [],
      renditionId: body.renditionId,
      renditionKind: body.renditionKind,
      renditionLabel: body.renditionLabel,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    store.upsertWork(work);

    if (!store.getShare(work.id, caller.id)) {
      store.upsertShare({
        workId: work.id,
        userId: caller.id,
        role: "owner",
        createdAt: now,
      });
    }

    return json(200, { work });
  }

  // Share work with a member
  const shareMatch = path.match(/^\/v1\/works\/([^/]+)\/share$/);
  if (method === "POST" && shareMatch) {
    const workId = decodeURIComponent(shareMatch[1] ?? "");
    const callerShare = store.getShare(workId, caller.id);
    if (!callerShare || (callerShare.role !== "owner" && caller.role !== "owner")) {
      return apiError(403, "forbidden", "Only the work owner can share this title.");
    }
    const body = await parseJsonBody(request, shareWorkSchema);
    if (body instanceof Response) return body;

    const targetExists = store.listMembers().some((m) => m.id === body.userId);
    if (!targetExists) {
      return apiError(404, "not_found", "Member not found.");
    }

    store.upsertShare({
      workId,
      userId: body.userId,
      role: body.role,
      createdAt: new Date().toISOString(),
    });
    return json(200, { shared: true });
  }

  // Unshare work
  const unshareMatch = path.match(/^\/v1\/works\/([^/]+)\/share\/([^/]+)$/);
  if (method === "DELETE" && unshareMatch) {
    const workId = decodeURIComponent(unshareMatch[1] ?? "");
    const targetUserId = decodeURIComponent(unshareMatch[2] ?? "");
    const callerShare = store.getShare(workId, caller.id);
    if (!callerShare || (callerShare.role !== "owner" && caller.role !== "owner")) {
      return apiError(403, "forbidden", "Only the work owner can revoke sharing.");
    }
    store.deleteShare(workId, targetUserId);
    return json(200, { removed: true });
  }

  // Locations
  if (method === "PUT" && path === "/v1/locations") {
    const body = await parseJsonBody(request, putLocationSchema);
    if (body instanceof Response) return body;

    const share = store.getShare(body.workId, caller.id);
    if (!share) {
      return apiError(403, "forbidden", "You do not have access to this work.");
    }

    const incoming: SyncLocation = {
      renditionId: body.renditionId,
      workId: body.workId,
      userId: caller.id,
      locator: toDomainLocator(body.locator),
      updatedAt: body.updatedAt,
      deviceId: body.deviceId,
    };
    const result = store.upsertLocation(incoming);
    return json(200, {
      saved: result.saved,
      discarded: !result.saved,
      location: result.location,
    });
  }

  const workLocsMatch = path.match(/^\/v1\/works\/([^/]+)\/locations$/);
  if (method === "GET" && workLocsMatch) {
    const workId = decodeURIComponent(workLocsMatch[1] ?? "");
    const share = store.getShare(workId, caller.id);
    if (!share) {
      return apiError(403, "forbidden", "You do not have access to this work.");
    }
    return json(200, { locations: store.listLocationsForWork(workId) });
  }

  // Annotations list
  const workAnnsMatch = path.match(/^\/v1\/works\/([^/]+)\/annotations$/);
  if (method === "GET" && workAnnsMatch) {
    const workId = decodeURIComponent(workAnnsMatch[1] ?? "");
    const share = store.getShare(workId, caller.id);
    if (!share) {
      return apiError(403, "forbidden", "You do not have access to this work.");
    }
    const since = url.searchParams.get("since") ?? undefined;
    return json(200, {
      annotations: store.listAnnotationsForWork(workId, caller.id, since),
    });
  }

  // Upsert annotation (viewers are strictly forbidden)
  if (method === "PUT" && path === "/v1/annotations") {
    if (caller.role === "viewer") {
      return apiError(403, "forbidden", "Viewers can read shared notes but cannot add them.");
    }
    const body = await parseJsonBody(request, putAnnotationSchema);
    if (body instanceof Response) return body;

    const share = store.getShare(body.workId, caller.id);
    if (!share) {
      return apiError(403, "forbidden", "You do not have access to this work.");
    }
    if (share.role === "viewer") {
      return apiError(403, "forbidden", "Viewers can read shared notes but cannot add them.");
    }

    const existing = store.getAnnotation(body.id);
    if (existing && existing.userId !== caller.id && share.role !== "owner") {
      return apiError(403, "forbidden", "You can only edit your own notes.");
    }

    const record: SyncAnnotationRecord = {
      id: body.id,
      workId: body.workId,
      renditionId: body.renditionId,
      userId: existing?.userId ?? caller.id,
      kind: body.kind,
      locator: toDomainLocator(body.locator),
      ...(body.body !== undefined ? { body: body.body } : {}),
      ...(body.color !== undefined ? { color: body.color } : {}),
      ...(body.mediaAssetId !== undefined ? { mediaAssetId: body.mediaAssetId } : {}),
      visibility: body.visibility,
      createdAt: body.createdAt,
      updatedAt: body.updatedAt,
      ...(body.deletedAt !== undefined ? { deletedAt: body.deletedAt } : {}),
    };
    store.upsertAnnotation(record);
    return json(200, { annotation: store.getAnnotation(record.id) });
  }

  // Delete annotation (author or work owner only; viewer forbidden)
  const delAnnMatch = path.match(/^\/v1\/annotations\/([^/]+)$/);
  if (method === "DELETE" && delAnnMatch) {
    if (caller.role === "viewer") {
      return apiError(403, "forbidden", "Viewers cannot delete notes.");
    }
    const annId = decodeURIComponent(delAnnMatch[1] ?? "");
    const existing = store.getAnnotation(annId);
    if (!existing) {
      return apiError(404, "not_found", "Annotation not found.");
    }
    const share = store.getShare(existing.workId, caller.id);
    if (!share || share.role === "viewer") {
      return apiError(403, "forbidden", "You do not have permission to delete this note.");
    }
    if (existing.userId !== caller.id && share.role !== "owner") {
      return apiError(403, "forbidden", "Only the author or owner can delete this note.");
    }
    store.softDeleteAnnotation(annId, new Date().toISOString());
    return json(200, { deleted: true });
  }

  // Media assets (audio/image note attachments only; never EPUB/PDF/CBZ)
  if (method === "POST" && path === "/v1/assets") {
    if (caller.role === "viewer") {
      return apiError(403, "forbidden", "Viewers cannot upload media notes.");
    }
    const mime =
      (request.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!mime.startsWith("audio/") && !mime.startsWith("image/")) {
      return apiError(
        400,
        "bad_request",
        "Only audio and image note attachments are accepted here. Book files stay on your device.",
      );
    }
    const buf = new Uint8Array(await request.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_ASSET_BYTES) {
      return apiError(400, "quota", "Attachment must be between 1 byte and 5 MB.");
    }
    if (store.getTotalAssetBytes() + buf.byteLength > MAX_CIRCLE_QUOTA_BYTES) {
      return apiError(403, "quota", "This circle's media storage quota is full.");
    }
    const id = crypto.randomUUID();
    store.saveAsset({
      id,
      ownerId: caller.id,
      mime,
      byteSize: buf.byteLength,
      data: buf,
      createdAt: new Date().toISOString(),
    });
    return json(201, { id, mime, byteSize: buf.byteLength });
  }

  const assetMatch = path.match(/^\/v1\/assets\/([^/]+)$/);
  if (method === "GET" && assetMatch) {
    const assetId = decodeURIComponent(assetMatch[1] ?? "");
    const asset = store.getAsset(assetId);
    if (!asset) {
      return apiError(404, "not_found", "Media attachment not found.");
    }
    return new Response(new Blob([Uint8Array.from(asset.data)], { type: asset.mime }), {
      status: 200,
      headers: { "content-type": asset.mime },
    });
  }

  return apiError(404, "not_found", "Sync endpoint not found.");
}
