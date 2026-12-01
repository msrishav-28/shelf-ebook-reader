import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "bun:test";

const idb = new IDBFactory();
(globalThis as Record<string, unknown>)["indexedDB"] = idb;
(globalThis as Record<string, unknown>)["IDBKeyRange"] = IDBKeyRange;
Dexie.dependencies.indexedDB = idb;
Dexie.dependencies.IDBKeyRange = IDBKeyRange;

import {
  createAnnotation,
  deleteAnnotation,
  exportBackup,
  getDb,
  importBackup,
  listAnnotationsForWork,
  loadMediaAssetBlob,
  resetDbInstanceForTesting,
  saveMediaAsset,
} from "@/db";
import { computeDownscaledDimensions, validateVoiceDuration } from "@/lib/media-processing";

describe("Phase 2: Voice notes, image downscaling, OPFS/Dexie media, and comic regions", () => {
  beforeEach(async () => {
    resetDbInstanceForTesting();
    const db = getDb();
    await db.open();
    await Promise.all([
      db.annotations.clear(),
      db.mediaAssets.clear(),
      db.fileBlobs.clear(),
      db.meta.clear(),
    ]);
  });

  it("enforces the 30-second voice limit with a clear human sentence", () => {
    expect(() => validateVoiceDuration(15_000)).not.toThrow();
    expect(() => validateVoiceDuration(30_000)).not.toThrow();
    expect(() => validateVoiceDuration(30_001)).toThrow("30 seconds or shorter");
    expect(() => validateVoiceDuration(0)).toThrow("empty");
  });

  it("computes downscaled image dimensions with max edge 1600px", () => {
    expect(computeDownscaledDimensions(800, 600)).toEqual({
      width: 800,
      height: 600,
      resized: false,
    });
    expect(computeDownscaledDimensions(3200, 1600)).toEqual({
      width: 1600,
      height: 800,
      resized: true,
    });
    expect(computeDownscaledDimensions(1200, 2400)).toEqual({
      width: 800,
      height: 1600,
      resized: true,
    });
  });

  it("saves, loads, and cleans up voice/image media assets with annotations", async () => {
    const audioBlob = new Blob(["fake-audio-bytes"], { type: "audio/webm" });
    const asset = await saveMediaAsset({
      kind: "audio",
      blob: audioBlob,
      mime: "audio/webm",
      durationMs: 12_000,
    });

    const ann = await createAnnotation({
      workId: "comic-1",
      renditionId: "ren-comic-1",
      kind: "voice",
      locator: {
        type: "image_region",
        page: 2,
        rect: { x: 0.2, y: 0.3, w: 0.4, h: 0.2 },
      },
      mediaAssetId: asset.id,
      body: "Panel voice note",
    });

    const loaded = await loadMediaAssetBlob(asset.id);
    expect(loaded).not.toBeNull();
    expect(loaded?.asset.durationMs).toBe(12_000);

    await expect(
      saveMediaAsset({
        kind: "audio",
        blob: audioBlob,
        mime: "audio/webm",
        durationMs: 45_000,
      }),
    ).rejects.toThrow("30 seconds or shorter");

    await deleteAnnotation(ann.id);
    expect(await listAnnotationsForWork("comic-1")).toHaveLength(0);
    expect(await loadMediaAssetBlob(asset.id)).toBeNull();
  });

  it("preserves comic image_region annotations in backup export and restore", async () => {
    await createAnnotation({
      workId: "comic-2",
      renditionId: "ren-comic-2",
      kind: "note",
      locator: {
        type: "image_region",
        chapterId: "ch-1",
        page: 4,
        rect: { x: 0.1, y: 0.15, w: 0.3, h: 0.25 },
      },
      body: "Detail in corner",
    });

    const backup = await exportBackup();
    await getDb().annotations.clear();
    const res = await importBackup(JSON.stringify(backup));
    expect(res.annotations).toBe(1);

    const restored = await listAnnotationsForWork("comic-2");
    expect(restored[0]?.locator).toEqual({
      type: "image_region",
      chapterId: "ch-1",
      page: 4,
      rect: { x: 0.1, y: 0.15, w: 0.3, h: 0.25 },
    });
  });
});
