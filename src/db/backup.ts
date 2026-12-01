import { z } from "zod";
import type {
  Annotation,
  HistoryEvent,
  LocationRecord,
  Locator,
  Rendition,
  ShelfBackup,
  ShelfCategory,
  Work,
} from "@/domain";
import { getDb } from "./database";

const rectSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});

const locatorSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pdf_page"), page: z.number().int().min(1) }),
  z.object({
    type: z.literal("pdf_text"),
    page: z.number().int().min(1),
    rects: z.array(rectSchema),
    selectedText: z.string().optional(),
  }),
  z.object({
    type: z.literal("epub_cfi"),
    cfi: z.string(),
    selectedText: z.string().optional(),
  }),
  z.object({
    type: z.literal("image_page"),
    chapterId: z.string().optional(),
    page: z.number().int().min(1),
  }),
  z.object({
    type: z.literal("image_region"),
    chapterId: z.string().optional(),
    page: z.number().int().min(1),
    rect: rectSchema,
  }),
]);

type ParsedLocator = z.infer<typeof locatorSchema>;

function normalizeLocator(loc: ParsedLocator): Locator {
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

const workSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  sortTitle: z.string(),
  authors: z.array(z.string()),
  tags: z.array(z.string()),
  nsfw: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const renditionSchema = z.object({
  id: z.string().min(1),
  workId: z.string().min(1),
  kind: z.enum([
    "local_pdf",
    "local_epub",
    "local_cbz",
    "local_images",
    "komga_series",
    "kavita_series",
    "opds_entry",
  ]),
  source: z.union([
    z.object({ fileName: z.string(), mime: z.string() }),
    z.object({ connectorId: z.string(), seriesId: z.string(), title: z.string() }),
    z.object({ connectorId: z.string(), seriesId: z.number(), title: z.string() }),
    z.object({
      connectorId: z.string(),
      entryId: z.string(),
      title: z.string(),
      href: z.string(),
      mime: z.string(),
    }),
  ]),
  addedAt: z.string(),
});

const locationSchema = z.object({
  renditionId: z.string().min(1),
  userId: z.string().min(1),
  locator: locatorSchema,
  updatedAt: z.string(),
  deviceId: z.string(),
});

const annotationSchema = z.object({
  id: z.string().min(1),
  workId: z.string().min(1),
  renditionId: z.string().min(1),
  userId: z.string().min(1),
  kind: z.enum(["highlight", "note", "voice", "image"]),
  locator: locatorSchema,
  body: z.string().optional(),
  color: z.string().optional(),
  mediaAssetId: z.string().optional(),
  visibility: z.enum(["private", "circle"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().optional(),
});

const shelfSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  hidden: z.boolean(),
  workIds: z.array(z.string()),
  pinHash: z.string().optional(),
});

const historySchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  workId: z.string().min(1),
  renditionId: z.string().min(1),
  locator: locatorSchema,
  at: z.string(),
});

const backupSchema = z.object({
  v: z.literal(1),
  exportedAt: z.string(),
  works: z.array(workSchema),
  renditions: z.array(renditionSchema),
  locations: z.array(locationSchema),
  annotations: z.array(annotationSchema).default([]),
  shelves: z.array(shelfSchema).default([]),
  history: z.array(historySchema).default([]),
});

export async function exportBackup(): Promise<ShelfBackup> {
  const db = getDb();
  const [works, renditions, locations, annotations, shelves, history] = await db.transaction(
    "r",
    [db.works, db.renditions, db.locations, db.annotations, db.shelves, db.history],
    async () => {
      return Promise.all([
        db.works.toArray(),
        db.renditions.toArray(),
        db.locations.toArray(),
        db.annotations.toArray(),
        db.shelves.toArray(),
        db.history.toArray(),
      ]);
    },
  );

  return {
    v: 1,
    exportedAt: new Date().toISOString(),
    works,
    renditions,
    locations,
    annotations,
    shelves,
    history,
  };
}

export async function importBackup(jsonText: string): Promise<{
  works: number;
  renditions: number;
  locations: number;
  annotations: number;
  history: number;
}> {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error("That file is not valid JSON.");
  }

  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("That file does not match the Shelf backup format.");
  }

  const data = parsed.data;
  const db = getDb();

  const works: Work[] = data.works;
  const renditions: Rendition[] = data.renditions;
  const locations: LocationRecord[] = data.locations.map((loc) => ({
    renditionId: loc.renditionId,
    userId: loc.userId,
    locator: normalizeLocator(loc.locator),
    updatedAt: loc.updatedAt,
    deviceId: loc.deviceId,
  }));
  const annotations: Annotation[] = data.annotations.map((ann) => ({
    id: ann.id,
    workId: ann.workId,
    renditionId: ann.renditionId,
    userId: ann.userId,
    kind: ann.kind,
    locator: normalizeLocator(ann.locator),
    ...(ann.body !== undefined ? { body: ann.body } : {}),
    ...(ann.color !== undefined ? { color: ann.color } : {}),
    ...(ann.mediaAssetId !== undefined ? { mediaAssetId: ann.mediaAssetId } : {}),
    visibility: ann.visibility,
    createdAt: ann.createdAt,
    updatedAt: ann.updatedAt,
    ...(ann.deletedAt !== undefined ? { deletedAt: ann.deletedAt } : {}),
  }));
  const shelves: ShelfCategory[] = data.shelves.map((s) => ({
    id: s.id,
    name: s.name,
    hidden: s.hidden,
    workIds: s.workIds,
    ...(s.pinHash !== undefined ? { pinHash: s.pinHash } : {}),
  }));
  const history: HistoryEvent[] = data.history.map((h) => ({
    id: h.id,
    userId: h.userId,
    workId: h.workId,
    renditionId: h.renditionId,
    locator: normalizeLocator(h.locator),
    at: h.at,
  }));

  await db.transaction(
    "rw",
    [db.works, db.renditions, db.locations, db.annotations, db.shelves, db.history],
    async () => {
      if (works.length > 0) await db.works.bulkPut(works);
      if (renditions.length > 0) await db.renditions.bulkPut(renditions);
      if (locations.length > 0) await db.locations.bulkPut(locations);
      if (annotations.length > 0) await db.annotations.bulkPut(annotations);
      if (shelves.length > 0) await db.shelves.bulkPut(shelves);
      if (history.length > 0) await db.history.bulkPut(history);
    },
  );

  return {
    works: works.length,
    renditions: renditions.length,
    locations: locations.length,
    annotations: annotations.length,
    history: history.length,
  };
}
