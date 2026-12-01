import Dexie, { type Table } from "dexie";
import type {
  Annotation,
  Connector,
  FileBlobRecord,
  HistoryEvent,
  LocationRecord,
  MediaAsset,
  Rendition,
  Secret,
  ShelfCategory,
  Work,
} from "@/domain";

export type MetaRecord = {
  key: string;
  value: string;
};

export class ShelfDatabase extends Dexie {
  works!: Table<Work, string>;
  renditions!: Table<Rendition, string>;
  locations!: Table<LocationRecord, [string, string]>;
  fileBlobs!: Table<FileBlobRecord, string>;
  meta!: Table<MetaRecord, string>;
  history!: Table<HistoryEvent, string>;
  connectors!: Table<Connector, string>;
  secrets!: Table<Secret, string>;
  shelves!: Table<ShelfCategory, string>;
  annotations!: Table<Annotation, string>;
  mediaAssets!: Table<MediaAsset, string>;

  constructor() {
    super("suvadi-shelf");
    this.version(1).stores({
      works: "id, sortTitle, updatedAt, createdAt",
      renditions: "id, workId, kind",
      locations: "[renditionId+userId], renditionId, updatedAt",
      fileBlobs: "id",
      meta: "key",
    });
    this.version(2).stores({
      works: "id, sortTitle, updatedAt, createdAt",
      renditions: "id, workId, kind",
      locations: "[renditionId+userId], renditionId, updatedAt",
      fileBlobs: "id",
      meta: "key",
      history: "id, userId, workId, renditionId, at",
      connectors: "id, type, baseUrl, label",
      secrets: "id",
      shelves: "id, name, hidden",
    });
    this.version(3).stores({
      works: "id, sortTitle, updatedAt, createdAt",
      renditions: "id, workId, kind",
      locations: "[renditionId+userId], renditionId, updatedAt",
      fileBlobs: "id",
      meta: "key",
      history: "id, userId, workId, renditionId, at",
      connectors: "id, type, baseUrl, label",
      secrets: "id",
      shelves: "id, name, hidden",
      annotations: "id, workId, renditionId, userId, createdAt, deletedAt",
    });
    this.version(4).stores({
      works: "id, sortTitle, updatedAt, createdAt",
      renditions: "id, workId, kind",
      locations: "[renditionId+userId], renditionId, updatedAt",
      fileBlobs: "id",
      meta: "key",
      history: "id, userId, workId, renditionId, at",
      connectors: "id, type, baseUrl, label",
      secrets: "id",
      shelves: "id, name, hidden",
      annotations: "id, workId, renditionId, userId, createdAt, deletedAt",
      mediaAssets: "id, kind, localPath",
    });
  }
}

let instance: ShelfDatabase | undefined;

export function getDb(): ShelfDatabase {
  if (typeof indexedDB === "undefined") {
    throw new Error("This browser cannot store your library.");
  }
  if (!instance) {
    instance = new ShelfDatabase();
  }
  return instance;
}

export function resetDbInstanceForTesting(): void {
  instance = undefined;
}
