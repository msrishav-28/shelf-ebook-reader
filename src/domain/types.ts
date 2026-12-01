export const LOCAL_USER_ID = "local";

export type LocalRenditionKind = "local_pdf" | "local_epub" | "local_cbz" | "local_images";
export type RemoteRenditionKind = "komga_series" | "kavita_series" | "opds_entry";
export type RenditionKind = LocalRenditionKind | RemoteRenditionKind;

export type Work = {
  id: string;
  title: string;
  sortTitle: string;
  authors: string[];
  tags: string[];
  nsfw: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LocalRenditionSource = {
  fileName: string;
  mime: string;
};

export type KomgaRenditionSource = {
  connectorId: string;
  seriesId: string;
  title: string;
};

export type KavitaRenditionSource = {
  connectorId: string;
  seriesId: number;
  title: string;
};

export type OpdsRenditionSource = {
  connectorId: string;
  entryId: string;
  title: string;
  href: string;
  mime: string;
};

export type RenditionSource =
  LocalRenditionSource | KomgaRenditionSource | KavitaRenditionSource | OpdsRenditionSource;

export type Rendition = {
  id: string;
  workId: string;
  kind: RenditionKind;
  source: RenditionSource;
  addedAt: string;
};

export type Rect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type PdfPageLocator = { type: "pdf_page"; page: number };
export type PdfTextLocator = {
  type: "pdf_text";
  page: number;
  rects: Rect[];
  selectedText?: string;
};
export type EpubCfiLocator = { type: "epub_cfi"; cfi: string; selectedText?: string };
export type ImagePageLocator = { type: "image_page"; chapterId?: string; page: number };
export type ImageRegionLocator = {
  type: "image_region";
  chapterId?: string;
  page: number;
  rect: Rect;
};

export type Locator =
  PdfPageLocator | PdfTextLocator | EpubCfiLocator | ImagePageLocator | ImageRegionLocator;

export type LocationRecord = {
  renditionId: string;
  userId: string;
  locator: Locator;
  updatedAt: string;
  deviceId: string;
};

export type FileBlobRecord = {
  id: string;
  blob: Blob;
  fileName: string;
  mime: string;
};

export type HistoryEvent = {
  id: string;
  userId: string;
  workId: string;
  renditionId: string;
  locator: Locator;
  at: string;
};

export type ConnectorType = "komga" | "kavita" | "opds";

export type Connector = {
  id: string;
  type: ConnectorType;
  baseUrl: string;
  label: string;
  secretId?: string;
  createdAt: string;
  updatedAt: string;
};

export type Secret = {
  id: string;
  value: string;
  updatedAt: string;
};

export type ShelfCategory = {
  id: string;
  name: string;
  hidden: boolean;
  workIds: string[];
  pinHash?: string;
};

export type AppSettings = {
  downloadedOnly: boolean;
  incognito: boolean;
};

export type AnnotationKind = "highlight" | "note" | "voice" | "image";
export type AnnotationVisibility = "private" | "circle";

export type Annotation = {
  id: string;
  workId: string;
  renditionId: string;
  userId: string;
  kind: AnnotationKind;
  locator: Locator;
  body?: string;
  color?: string;
  mediaAssetId?: string;
  visibility: AnnotationVisibility;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};

export type MediaAssetKind = "audio" | "image" | "cover";

export type MediaAsset = {
  id: string;
  kind: MediaAssetKind;
  mime: string;
  byteSize: number;
  localPath?: string;
  remoteId?: string;
  durationMs?: number;
  createdAt: string;
};

export type ShelfBackup = {
  v: 1;
  exportedAt: string;
  works: Work[];
  renditions: Rendition[];
  locations: LocationRecord[];
  annotations: Annotation[];
  shelves: ShelfCategory[];
  history: HistoryEvent[];
};

export function isLocalRenditionKind(kind: RenditionKind): kind is LocalRenditionKind {
  return (
    kind === "local_pdf" || kind === "local_epub" || kind === "local_cbz" || kind === "local_images"
  );
}

export function isKomgaSource(source: RenditionSource): source is KomgaRenditionSource {
  return "connectorId" in source && "seriesId" in source && typeof source.seriesId === "string";
}

export function isKavitaSource(source: RenditionSource): source is KavitaRenditionSource {
  return "connectorId" in source && "seriesId" in source && typeof source.seriesId === "number";
}

export function isOpdsSource(source: RenditionSource): source is OpdsRenditionSource {
  return "connectorId" in source && "entryId" in source && "href" in source;
}
