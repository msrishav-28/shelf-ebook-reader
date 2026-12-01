import type { MediaAsset, MediaAssetKind } from "@/domain";
import { checkStorageQuota, validateVoiceDuration } from "@/lib/media-processing";
import { getDb } from "./database";

const OPFS_MEDIA_DIR = "shelf-media";

async function getOpfsMediaDir(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) {
    return null;
  }
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_MEDIA_DIR, { create: true });
  } catch {
    return null;
  }
}

export async function saveMediaAsset(input: {
  kind: MediaAssetKind;
  blob: Blob;
  mime: string;
  durationMs?: number;
}): Promise<MediaAsset> {
  if (input.kind === "audio") {
    validateVoiceDuration(input.durationMs ?? 0);
  }

  const quotaCheck = await checkStorageQuota(input.blob.size);
  if (!quotaCheck.ok) {
    throw new Error(quotaCheck.message);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const ext = input.kind === "audio" ? "webm" : "jpg";
  const fileName = `${id}.${ext}`;
  let localPath: string | undefined;

  const dir = await getOpfsMediaDir();
  if (dir) {
    try {
      const handle = await dir.getFileHandle(fileName, { create: true });
      const writable = await handle.createWritable();
      await writable.write(input.blob);
      await writable.close();
      localPath = `${OPFS_MEDIA_DIR}/${fileName}`;
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "";
      if (msg.toLowerCase().includes("quota")) {
        throw new Error(
          "Your device storage is full. Free up space or remove old downloads before saving media.",
        );
      }
      // Fall back to IndexedDB fileBlobs if OPFS write is unsupported in this context
    }
  }

  const db = getDb();
  if (!localPath) {
    await db.fileBlobs.put({
      id: `media-${id}`,
      blob: input.blob,
      fileName,
      mime: input.mime,
    });
  }

  const asset: MediaAsset = {
    id,
    kind: input.kind,
    mime: input.mime,
    byteSize: input.blob.size,
    ...(localPath ? { localPath } : {}),
    ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
    createdAt: now,
  };

  await db.mediaAssets.put(asset);
  return asset;
}

export async function loadMediaAssetBlob(
  assetId: string,
): Promise<{ asset: MediaAsset; blob: Blob } | null> {
  const db = getDb();
  const asset = await db.mediaAssets.get(assetId);
  if (!asset) return null;

  if (asset.localPath) {
    const dir = await getOpfsMediaDir();
    if (dir) {
      try {
        const fileName = asset.localPath.replace(`${OPFS_MEDIA_DIR}/`, "");
        const handle = await dir.getFileHandle(fileName);
        const file = await handle.getFile();
        return { asset, blob: file };
      } catch {
        // Fall through to check fileBlobs fallback
      }
    }
  }

  const fallback = await db.fileBlobs.get(`media-${assetId}`);
  if (!fallback) return null;
  return { asset, blob: fallback.blob };
}

export async function deleteMediaAsset(assetId: string): Promise<void> {
  const db = getDb();
  const asset = await db.mediaAssets.get(assetId);
  if (asset?.localPath) {
    const dir = await getOpfsMediaDir();
    if (dir) {
      try {
        const fileName = asset.localPath.replace(`${OPFS_MEDIA_DIR}/`, "");
        await dir.removeEntry(fileName);
      } catch {
        // Ignore missing OPFS file during cleanup
      }
    }
  }
  await db.fileBlobs.delete(`media-${assetId}`);
  await db.mediaAssets.delete(assetId);
}
