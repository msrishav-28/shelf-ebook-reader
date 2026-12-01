import { LOCAL_USER_ID, type Annotation, type AnnotationKind, type Locator } from "@/domain";
import { getDb } from "./database";
import { deleteMediaAsset } from "./media";
import { getSettings } from "./settings";

export class IncognitoConfirmationError extends Error {
  constructor() {
    super("Incognito mode is on. Confirm before saving a highlight or note.");
    this.name = "IncognitoConfirmationError";
  }
}

export async function listAnnotationsForWork(workId: string): Promise<Annotation[]> {
  const rows = await getDb().annotations.where("workId").equals(workId).toArray();
  return rows.filter((a) => !a.deletedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createAnnotation(
  input: {
    workId: string;
    renditionId: string;
    kind: AnnotationKind;
    locator: Locator;
    body?: string;
    color?: string;
    mediaAssetId?: string;
  },
  options: { allowInIncognito?: boolean } = {},
): Promise<Annotation> {
  const settings = await getSettings();
  if (settings.incognito && !options.allowInIncognito) {
    throw new IncognitoConfirmationError();
  }

  if ((input.kind === "voice" || input.kind === "image") && !input.mediaAssetId) {
    throw new Error("A media attachment is required for voice or image notes.");
  }

  const now = new Date().toISOString();
  const annotation: Annotation = {
    id: crypto.randomUUID(),
    workId: input.workId,
    renditionId: input.renditionId,
    userId: LOCAL_USER_ID,
    kind: input.kind,
    locator: input.locator,
    ...(input.body?.trim() ? { body: input.body.trim() } : {}),
    ...(input.color ? { color: input.color } : {}),
    ...(input.mediaAssetId ? { mediaAssetId: input.mediaAssetId } : {}),
    visibility: "private",
    createdAt: now,
    updatedAt: now,
  };

  await getDb().annotations.put(annotation);
  return annotation;
}

export async function deleteAnnotation(id: string): Promise<void> {
  const db = getDb();
  const existing = await db.annotations.get(id);
  await db.annotations.delete(id);
  if (existing?.mediaAssetId) {
    await deleteMediaAsset(existing.mediaAssetId);
  }
}
