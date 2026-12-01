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
  IncognitoConfirmationError,
  listAnnotationsForWork,
  resetDbInstanceForTesting,
  updateSettings,
} from "@/db";

describe("Phase 1b: Solo highlights, text notes, Incognito guard, and Backup", () => {
  beforeEach(async () => {
    resetDbInstanceForTesting();
    const db = getDb();
    await db.open();
    await Promise.all([
      db.works.clear(),
      db.renditions.clear(),
      db.locations.clear(),
      db.annotations.clear(),
      db.history.clear(),
      db.meta.clear(),
    ]);
  });

  it("creates, lists, and deletes EPUB highlights and PDF page/text notes", async () => {
    const epubHighlight = await createAnnotation({
      workId: "work-epub",
      renditionId: "ren-epub",
      kind: "highlight",
      locator: {
        type: "epub_cfi",
        cfi: "epubcfi(/6/4!/4/2/1:0,/4/2/1:12)",
        selectedText: "Hello world.",
      },
    });

    const pdfPageNote = await createAnnotation({
      workId: "work-pdf",
      renditionId: "ren-pdf",
      kind: "note",
      locator: { type: "pdf_page", page: 2 },
      body: "Important diagram on page 2",
    });

    const pdfTextHighlight = await createAnnotation({
      workId: "work-pdf",
      renditionId: "ren-pdf",
      kind: "highlight",
      locator: {
        type: "pdf_text",
        page: 3,
        rects: [{ x: 0.1, y: 0.2, w: 0.5, h: 0.04 }],
        selectedText: "Key takeaway",
      },
    });

    expect(await listAnnotationsForWork("work-epub")).toHaveLength(1);
    expect(await listAnnotationsForWork("work-pdf")).toHaveLength(2);

    await deleteAnnotation(epubHighlight.id);
    expect(await listAnnotationsForWork("work-epub")).toHaveLength(0);

    await deleteAnnotation(pdfPageNote.id);
    await deleteAnnotation(pdfTextHighlight.id);
    expect(await listAnnotationsForWork("work-pdf")).toHaveLength(0);
  });

  it("blocks silent annotation creation in Incognito unless confirmed", async () => {
    await updateSettings({ incognito: true });

    await expect(
      createAnnotation({
        workId: "work-1",
        renditionId: "ren-1",
        kind: "note",
        locator: { type: "pdf_page", page: 1 },
        body: "Should require confirmation",
      }),
    ).rejects.toThrow(IncognitoConfirmationError);

    expect(await listAnnotationsForWork("work-1")).toHaveLength(0);

    const saved = await createAnnotation(
      {
        workId: "work-1",
        renditionId: "ren-1",
        kind: "note",
        locator: { type: "pdf_page", page: 1 },
        body: "Confirmed in incognito",
      },
      { allowInIncognito: true },
    );

    expect(saved.body).toBe("Confirmed in incognito");
    expect(await listAnnotationsForWork("work-1")).toHaveLength(1);
  });

  it("includes annotations in backup export and restore", async () => {
    await createAnnotation({
      workId: "work-1",
      renditionId: "ren-1",
      kind: "note",
      locator: { type: "epub_cfi", cfi: "epubcfi(/6/2!/4/2)", selectedText: "Line" },
      body: "My note",
    });

    const backup = await exportBackup();
    expect(backup.annotations).toHaveLength(1);

    await getDb().annotations.clear();
    expect(await listAnnotationsForWork("work-1")).toHaveLength(0);

    const result = await importBackup(JSON.stringify(backup));
    expect(result.annotations).toBe(1);
    const restored = await listAnnotationsForWork("work-1");
    expect(restored).toHaveLength(1);
    expect(restored[0]?.body).toBe("My note");
  });
});
