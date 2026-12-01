import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type {
  CircleMember,
  CircleRole,
  SyncAnnotationRecord,
  SyncAssetRecord,
  SyncInvite,
  SyncLocation,
  SyncUser,
  SyncWork,
  SyncWorkShare,
} from "./types";

export interface SyncStore {
  countUsers(): number;
  getUserByTokenHash(tokenHash: string): CircleMember | null;
  listMembers(): CircleMember[];
  createUserWithToken(input: { user: SyncUser; role: CircleRole; tokenHash: string }): void;
  revokeUser(userId: string): boolean;

  createInvite(invite: SyncInvite): void;
  getInvite(code: string): SyncInvite | null;
  markInviteUsed(code: string, userId: string): void;

  upsertWork(work: SyncWork): void;
  getWork(workId: string): SyncWork | null;
  listWorksForUser(userId: string): Array<SyncWork & { role: CircleRole }>;

  upsertShare(share: SyncWorkShare): void;
  deleteShare(workId: string, userId: string): boolean;
  getShare(workId: string, userId: string): SyncWorkShare | null;

  upsertLocation(location: SyncLocation): { saved: boolean; location: SyncLocation };
  listLocationsForWork(workId: string): SyncLocation[];

  upsertAnnotation(annotation: SyncAnnotationRecord): void;
  getAnnotation(id: string): SyncAnnotationRecord | null;
  listAnnotationsForWork(workId: string, callerId: string, since?: string): SyncAnnotationRecord[];
  softDeleteAnnotation(id: string, deletedAt: string): boolean;

  saveAsset(asset: SyncAssetRecord): void;
  getAsset(id: string): SyncAssetRecord | null;
  getTotalAssetBytes(): number;
}

export class MemorySyncStore implements SyncStore {
  protected users = new Map<string, CircleMember>();
  protected tokens = new Map<string, string>();
  protected invites = new Map<string, SyncInvite>();
  protected works = new Map<string, SyncWork>();
  protected shares = new Map<string, SyncWorkShare>();
  protected locations = new Map<string, SyncLocation>();
  protected annotations = new Map<string, SyncAnnotationRecord>();
  protected assets = new Map<string, SyncAssetRecord>();

  protected persist(): void {
    // In-memory store does not write to disk.
  }

  countUsers(): number {
    return this.users.size;
  }

  getUserByTokenHash(tokenHash: string): CircleMember | null {
    const userId = this.tokens.get(tokenHash);
    if (!userId) return null;
    return this.users.get(userId) ?? null;
  }

  listMembers(): CircleMember[] {
    return Array.from(this.users.values());
  }

  createUserWithToken(input: { user: SyncUser; role: CircleRole; tokenHash: string }): void {
    this.users.set(input.user.id, { ...input.user, role: input.role });
    this.tokens.set(input.tokenHash, input.user.id);
    this.persist();
  }

  revokeUser(userId: string): boolean {
    const existed = this.users.delete(userId);
    for (const [hash, uid] of this.tokens.entries()) {
      if (uid === userId) this.tokens.delete(hash);
    }
    for (const [key, share] of this.shares.entries()) {
      if (share.userId === userId) this.shares.delete(key);
    }
    if (existed) this.persist();
    return existed;
  }

  createInvite(invite: SyncInvite): void {
    this.invites.set(invite.code, invite);
    this.persist();
  }

  getInvite(code: string): SyncInvite | null {
    return this.invites.get(code) ?? null;
  }

  markInviteUsed(code: string, userId: string): void {
    const existing = this.invites.get(code);
    if (existing) {
      this.invites.set(code, { ...existing, usedBy: userId });
      this.persist();
    }
  }

  upsertWork(work: SyncWork): void {
    this.works.set(work.id, work);
    this.persist();
  }

  getWork(workId: string): SyncWork | null {
    return this.works.get(workId) ?? null;
  }

  listWorksForUser(userId: string): Array<SyncWork & { role: CircleRole }> {
    const out: Array<SyncWork & { role: CircleRole }> = [];
    for (const share of this.shares.values()) {
      if (share.userId !== userId) continue;
      const work = this.works.get(share.workId);
      if (work) {
        out.push({ ...work, role: share.role });
      }
    }
    return out;
  }

  upsertShare(share: SyncWorkShare): void {
    this.shares.set(`${share.workId}:${share.userId}`, share);
    this.persist();
  }

  deleteShare(workId: string, userId: string): boolean {
    const deleted = this.shares.delete(`${workId}:${userId}`);
    if (deleted) this.persist();
    return deleted;
  }

  getShare(workId: string, userId: string): SyncWorkShare | null {
    return this.shares.get(`${workId}:${userId}`) ?? null;
  }

  upsertLocation(location: SyncLocation): { saved: boolean; location: SyncLocation } {
    const key = `${location.renditionId}:${location.userId}`;
    const existing = this.locations.get(key);
    if (existing && existing.updatedAt > location.updatedAt) {
      return { saved: false, location: existing };
    }
    this.locations.set(key, location);
    this.persist();
    return { saved: true, location };
  }

  listLocationsForWork(workId: string): SyncLocation[] {
    return Array.from(this.locations.values()).filter((l) => l.workId === workId);
  }

  upsertAnnotation(annotation: SyncAnnotationRecord): void {
    const existing = this.annotations.get(annotation.id);
    if (existing && existing.updatedAt > annotation.updatedAt) {
      return;
    }
    const author = this.users.get(annotation.userId);
    this.annotations.set(annotation.id, {
      ...annotation,
      ...(author ? { authorName: author.displayName, authorColor: author.color } : {}),
    });
    this.persist();
  }

  getAnnotation(id: string): SyncAnnotationRecord | null {
    return this.annotations.get(id) ?? null;
  }

  listAnnotationsForWork(workId: string, callerId: string, since?: string): SyncAnnotationRecord[] {
    return Array.from(this.annotations.values()).filter((ann) => {
      if (ann.workId !== workId) return false;
      if (ann.visibility !== "circle" && ann.userId !== callerId) return false;
      if (since && ann.updatedAt <= since) return false;
      return true;
    });
  }

  softDeleteAnnotation(id: string, deletedAt: string): boolean {
    const existing = this.annotations.get(id);
    if (!existing) return false;
    this.annotations.set(id, {
      ...existing,
      deletedAt,
      updatedAt: deletedAt,
    });
    this.persist();
    return true;
  }

  saveAsset(asset: SyncAssetRecord): void {
    this.assets.set(asset.id, asset);
    this.persist();
  }

  getAsset(id: string): SyncAssetRecord | null {
    return this.assets.get(id) ?? null;
  }

  getTotalAssetBytes(): number {
    let total = 0;
    for (const asset of this.assets.values()) {
      total += asset.byteSize;
    }
    return total;
  }
}

type PersistedSnapshot = {
  v: 1;
  users: [string, CircleMember][];
  tokens: [string, string][];
  invites: [string, SyncInvite][];
  works: [string, SyncWork][];
  shares: [string, SyncWorkShare][];
  locations: [string, SyncLocation][];
  annotations: [string, SyncAnnotationRecord][];
  assets: Array<Omit<SyncAssetRecord, "data"> & { dataBase64: string }>;
};

export class FileSyncStore extends MemorySyncStore {
  private readonly filePath: string;

  constructor(filePath: string) {
    super();
    this.filePath = resolve(filePath);
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!existsSync(this.filePath)) return;
    try {
      const raw = readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedSnapshot>;
      if (parsed.v !== 1) return;
      if (Array.isArray(parsed.users)) this.users = new Map(parsed.users);
      if (Array.isArray(parsed.tokens)) this.tokens = new Map(parsed.tokens);
      if (Array.isArray(parsed.invites)) this.invites = new Map(parsed.invites);
      if (Array.isArray(parsed.works)) this.works = new Map(parsed.works);
      if (Array.isArray(parsed.shares)) this.shares = new Map(parsed.shares);
      if (Array.isArray(parsed.locations)) this.locations = new Map(parsed.locations);
      if (Array.isArray(parsed.annotations)) this.annotations = new Map(parsed.annotations);
      if (Array.isArray(parsed.assets)) {
        this.assets = new Map(
          parsed.assets.map((a) => [
            a.id,
            {
              id: a.id,
              ownerId: a.ownerId,
              mime: a.mime,
              byteSize: a.byteSize,
              createdAt: a.createdAt,
              data: new Uint8Array(Buffer.from(a.dataBase64, "base64")),
            },
          ]),
        );
      }
    } catch {
      // If disk state is unreadable, start with empty maps rather than crashing
    }
  }

  protected override persist(): void {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const snapshot: PersistedSnapshot = {
      v: 1,
      users: Array.from(this.users.entries()),
      tokens: Array.from(this.tokens.entries()),
      invites: Array.from(this.invites.entries()),
      works: Array.from(this.works.entries()),
      shares: Array.from(this.shares.entries()),
      locations: Array.from(this.locations.entries()),
      annotations: Array.from(this.annotations.entries()),
      assets: Array.from(this.assets.values()).map((a) => ({
        id: a.id,
        ownerId: a.ownerId,
        mime: a.mime,
        byteSize: a.byteSize,
        createdAt: a.createdAt,
        dataBase64: Buffer.from(a.data).toString("base64"),
      })),
    };
    const tempPath = `${this.filePath}.tmp`;
    writeFileSync(tempPath, JSON.stringify(snapshot), "utf8");
    renameSync(tempPath, this.filePath);
  }
}

let sharedStore: SyncStore | undefined;

export function getSyncStore(): SyncStore {
  if (!sharedStore) {
    try {
      const dbPath =
        (typeof process !== "undefined" && process.env?.["SHELF_SYNC_DB_PATH"]) ||
        ".data/shelf-sync.json";
      sharedStore = new FileSyncStore(dbPath);
    } catch {
      sharedStore = new MemorySyncStore();
    }
  }
  return sharedStore;
}
