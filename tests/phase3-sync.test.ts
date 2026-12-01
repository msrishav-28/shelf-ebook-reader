import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "bun:test";
import { handleSyncRequest } from "@/sync/handler";
import { FileSyncStore, MemorySyncStore } from "@/sync/store";

async function req(
  store: MemorySyncStore,
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers["Authorization"] = `Bearer ${opts.token}`;
  if (opts.body !== undefined && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const init: RequestInit = { method, headers };
  if (opts.body !== undefined) {
    init.body =
      opts.body instanceof Uint8Array
        ? new Blob([Uint8Array.from(opts.body)], { type: headers["Content-Type"] })
        : JSON.stringify(opts.body);
  }

  const response = await handleSyncRequest(
    new Request(`http://localhost:5173${path}`, init),
    store,
  );
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: response.status, json };
}

describe("Phase 3: Circle invites, sharing, permissions, LWW sync, and security gates", () => {
  let store: MemorySyncStore;

  beforeEach(() => {
    store = new MemorySyncStore();
  });

  it("enforces fail-closed auth, invites, work sharing, viewer 403, kick, and no book upload", async () => {
    // 1. Unauthenticated fails closed
    const unauth = await req(store, "GET", "/v1/me");
    expect(unauth.status).toBe(401);

    // 2. Owner bootstraps; second bootstrap fails 403
    const boot = await req(store, "POST", "/v1/bootstrap", {
      body: { displayName: "Owner", color: "#1A73E8" },
    });
    expect(boot.status).toBe(201);
    const ownerToken = boot.json?.["token"] as string;
    const ownerUser = boot.json?.["user"] as { id: string };

    const secondBoot = await req(store, "POST", "/v1/bootstrap", {
      body: { displayName: "Attacker", color: "#FF0000" },
    });
    expect(secondBoot.status).toBe(403);

    // 3. Owner creates invites for Member and Viewer
    const memInvite = await req(store, "POST", "/v1/invites", {
      token: ownerToken,
      body: { role: "member", expiresInHours: 24 },
    });
    expect(memInvite.status).toBe(201);
    const memCode = memInvite.json?.["code"] as string;

    const viewInvite = await req(store, "POST", "/v1/invites", {
      token: ownerToken,
      body: { role: "viewer", expiresInHours: 24 },
    });
    expect(viewInvite.status).toBe(201);
    const viewCode = viewInvite.json?.["code"] as string;

    // Member & Viewer accept invites
    const memAccept = await req(store, "POST", "/v1/invites/accept", {
      body: { code: memCode, displayName: "Member", color: "#10B981" },
    });
    expect(memAccept.status).toBe(201);
    const memToken = memAccept.json?.["token"] as string;
    const memUser = memAccept.json?.["user"] as { id: string };

    // Reusing invite fails 410
    const reuse = await req(store, "POST", "/v1/invites/accept", {
      body: { code: memCode, displayName: "Duplicate", color: "#10B981" },
    });
    expect(reuse.status).toBe(410);

    const viewAccept = await req(store, "POST", "/v1/invites/accept", {
      body: { code: viewCode, displayName: "Viewer", color: "#F59E0B" },
    });
    expect(viewAccept.status).toBe(201);
    const viewToken = viewAccept.json?.["token"] as string;
    const viewUser = viewAccept.json?.["user"] as { id: string };

    // Non-owner cannot create invites
    const memCreateInvite = await req(store, "POST", "/v1/invites", {
      token: memToken,
      body: { role: "member", expiresInHours: 24 },
    });
    expect(memCreateInvite.status).toBe(403);

    // 4. Owner creates 2 works, shares only work-1
    await req(store, "POST", "/v1/works", {
      token: ownerToken,
      body: {
        id: "work-1",
        title: "Shared Book",
        sortTitle: "shared book",
        authors: [],
        tags: [],
        renditionId: "ren-1",
        renditionKind: "local_epub",
        renditionLabel: "EPUB",
      },
    });
    await req(store, "POST", "/v1/works", {
      token: ownerToken,
      body: {
        id: "work-2",
        title: "Private Book",
        sortTitle: "private book",
        authors: [],
        tags: [],
        renditionId: "ren-2",
        renditionKind: "local_pdf",
        renditionLabel: "PDF",
      },
    });

    await req(store, "POST", "/v1/works/work-1/share", {
      token: ownerToken,
      body: { userId: memUser.id, role: "member" },
    });
    await req(store, "POST", "/v1/works/work-1/share", {
      token: ownerToken,
      body: { userId: viewUser.id, role: "viewer" },
    });

    // Unshared work-2 is invisible to Member
    const memWorks = await req(store, "GET", "/v1/works", { token: memToken });
    expect((memWorks.json?.["works"] as Array<{ id: string }>).map((w) => w.id)).toEqual([
      "work-1",
    ]);

    const unsharedAnns = await req(store, "GET", "/v1/works/work-2/annotations", {
      token: memToken,
    });
    expect(unsharedAnns.status).toBe(403);

    // 5. Member adds circle annotation; Viewer can read it
    const now = new Date().toISOString();
    const putAnn = await req(store, "PUT", "/v1/annotations", {
      token: memToken,
      body: {
        id: "ann-1",
        workId: "work-1",
        renditionId: "ren-1",
        kind: "note",
        locator: { type: "epub_cfi", cfi: "epubcfi(/6/2!/4/2)", selectedText: "Line 1" },
        body: "Member note",
        visibility: "circle",
        createdAt: now,
        updatedAt: now,
      },
    });
    expect(putAnn.status).toBe(200);

    const viewRead = await req(store, "GET", "/v1/works/work-1/annotations", { token: viewToken });
    expect(viewRead.status).toBe(200);
    expect(viewRead.json?.["annotations"]).toHaveLength(1);

    // 6. Viewer cannot PUT or DELETE annotation (403)
    const viewWrite = await req(store, "PUT", "/v1/annotations", {
      token: viewToken,
      body: {
        id: "ann-viewer",
        workId: "work-1",
        renditionId: "ren-1",
        kind: "note",
        locator: { type: "epub_cfi", cfi: "epubcfi(/6/2!/4/2)" },
        body: "Should fail",
        visibility: "circle",
        createdAt: now,
        updatedAt: now,
      },
    });
    expect(viewWrite.status).toBe(403);

    const viewDelete = await req(store, "DELETE", "/v1/annotations/ann-1", { token: viewToken });
    expect(viewDelete.status).toBe(403);

    // 7. Last-write-wins on location sync
    const newer = await req(store, "PUT", "/v1/locations", {
      token: memToken,
      body: {
        renditionId: "ren-1",
        workId: "work-1",
        locator: { type: "pdf_page", page: 5 },
        updatedAt: "2026-12-01T12:00:00.000Z",
        deviceId: "dev-1",
      },
    });
    expect(newer.json?.["saved"]).toBe(true);

    const older = await req(store, "PUT", "/v1/locations", {
      token: memToken,
      body: {
        renditionId: "ren-1",
        workId: "work-1",
        locator: { type: "pdf_page", page: 2 },
        updatedAt: "2026-12-01T11:00:00.000Z",
        deviceId: "dev-2",
      },
    });
    expect(older.json?.["saved"]).toBe(false);
    expect(older.json?.["discarded"]).toBe(true);

    // 8. Kick member revokes token immediately
    const kick = await req(store, "DELETE", `/v1/members/${memUser.id}`, { token: ownerToken });
    expect(kick.status).toBe(200);

    const kickedMe = await req(store, "GET", "/v1/me", { token: memToken });
    expect(kickedMe.status).toBe(401);

    // Owner cannot kick self
    const selfKick = await req(store, "DELETE", `/v1/members/${ownerUser.id}`, {
      token: ownerToken,
    });
    expect(selfKick.status).toBe(400);

    // 9. Server rejects EPUB/PDF uploads on /v1/assets
    const pdfUpload = await req(store, "POST", "/v1/assets", {
      token: ownerToken,
      headers: { "Content-Type": "application/pdf" },
      body: new Uint8Array([1, 2, 3]),
    });
    expect(pdfUpload.status).toBe(400);

    const audioUpload = await req(store, "POST", "/v1/assets", {
      token: ownerToken,
      headers: { "Content-Type": "audio/webm" },
      body: new Uint8Array([1, 2, 3, 4]),
    });
    expect(audioUpload.status).toBe(201);
  });

  it("persists circle state and media assets across server restarts via FileSyncStore", async () => {
    const dir = mkdtempSync(join(tmpdir(), "shelf-sync-test-"));
    const dbFile = join(dir, "sync.json");

    try {
      const store1 = new FileSyncStore(dbFile);
      const boot = await req(store1, "POST", "/v1/bootstrap", {
        body: { displayName: "Owner", color: "#1A73E8" },
      });
      const token = boot.json?.["token"] as string;

      await req(store1, "POST", "/v1/works", {
        token,
        body: {
          id: "work-persist",
          title: "Persisted Work",
          sortTitle: "persisted work",
          authors: [],
          tags: [],
          renditionId: "ren-persist",
          renditionKind: "local_epub",
          renditionLabel: "EPUB",
        },
      });

      const assetRes = await req(store1, "POST", "/v1/assets", {
        token,
        headers: { "Content-Type": "audio/webm" },
        body: new Uint8Array([10, 20, 30, 40]),
      });
      const assetId = assetRes.json?.["id"] as string;

      // Simulate server restart with a fresh FileSyncStore reading the same file
      const store2 = new FileSyncStore(dbFile);
      const me = await req(store2, "GET", "/v1/me", { token });
      expect(me.status).toBe(200);
      expect((me.json?.["user"] as { displayName: string }).displayName).toBe("Owner");

      const works = await req(store2, "GET", "/v1/works", { token });
      expect((works.json?.["works"] as Array<{ id: string }>).map((w) => w.id)).toEqual([
        "work-persist",
      ]);

      const assetFetch = await handleSyncRequest(
        new Request(`http://localhost:5173/v1/assets/${assetId}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        store2,
      );
      expect(assetFetch.status).toBe(200);
      expect(new Uint8Array(await assetFetch.arrayBuffer())).toEqual(
        new Uint8Array([10, 20, 30, 40]),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
