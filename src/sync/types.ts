import type { Annotation, Locator } from "@/domain";

export type CircleRole = "owner" | "member" | "viewer";

export type SyncUser = {
  id: string;
  displayName: string;
  color: string;
  createdAt: string;
};

export type CircleMember = SyncUser & {
  role: CircleRole;
};

export type SyncInvite = {
  code: string;
  role: "member" | "viewer";
  createdBy: string;
  expiresAt: string;
  usedBy?: string;
  createdAt: string;
};

export type SyncWork = {
  id: string;
  title: string;
  sortTitle: string;
  authors: string[];
  tags: string[];
  renditionId: string;
  renditionKind: string;
  renditionLabel: string;
  createdAt: string;
  updatedAt: string;
};

export type SyncWorkShare = {
  workId: string;
  userId: string;
  role: CircleRole;
  createdAt: string;
};

export type SyncLocation = {
  renditionId: string;
  workId: string;
  userId: string;
  locator: Locator;
  updatedAt: string;
  deviceId: string;
};

export type SyncAssetRecord = {
  id: string;
  ownerId: string;
  mime: string;
  byteSize: number;
  data: Uint8Array;
  createdAt: string;
};

export type SyncAnnotationRecord = Annotation & {
  authorName?: string;
  authorColor?: string;
};

export const MAX_CIRCLE_MEMBERS = 10;
export const MAX_ASSET_BYTES = 5 * 1024 * 1024;
export const MAX_CIRCLE_QUOTA_BYTES = 50 * 1024 * 1024;
