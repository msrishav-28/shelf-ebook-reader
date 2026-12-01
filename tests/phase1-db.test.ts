import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "bun:test";

const idb = new IDBFactory();
(globalThis as Record<string, unknown>)["indexedDB"] = idb;
(globalThis as Record<string, unknown>)["IDBKeyRange"] = IDBKeyRange;
Dexie.dependencies.indexedDB = idb;
Dexie.dependencies.IDBKeyRange = IDBKeyRange;
import {
  clearHistory,
  deleteConnector,
  deleteHistoryEvent,
  exportBackup,
  getConnectorSecret,
  getDb,
  getLocation,
  importBackup,
  listConnectors,
  listHistoryItems,
  listWorks,
  recordHistoryEvent,
  resetDbInstanceForTesting,
  saveKomgaConnector,
  saveLocation,
  updateSettings,
} from "@/db";

describe("Phase 1: Dexie v2 persistence, Incognito, Secrets, and Backup", () => {
  beforeEach(async () => {
    resetDbInstanceForTesting();
    const db = getDb();
    await db.open();
    await Promise.all([
      db.works.clear(),
      db.renditions.clear(),
      db.locations.clear(),
      db.history.clear(),
      db.connectors.clear(),
      db.secrets.clear(),
      db.shelves.clear(),
      db.meta.clear(),
    ]);
  });

  it("records, lists, and deletes history events, and respects Incognito mode", async () => {
    const db = getDb();
    const now = new Date().toISOString();
    await db.works.put({
      id: "work-1",
      title: "Sample Book",
      sortTitle: "sample book",
      authors: [],
      tags: [],
      nsfw: false,
      createdAt: now,
      updatedAt: now,
    });
    await db.renditions.put({
      id: "ren-1",
      workId: "work-1",
      kind: "local_pdf",
      source: { fileName: "sample.pdf", mime: "application/pdf" },
      addedAt: now,
    });

    const recorded = await recordHistoryEvent("work-1", "ren-1", { type: "pdf_page", page: 2 });
    expect(recorded).toBe(true);

    let items = await listHistoryItems();
    expect(items).toHaveLength(1);
    expect(items[0]?.event.locator).toEqual({ type: "pdf_page", page: 2 });

    // Updating on the same day updates the existing history event rather than duplicating
    await recordHistoryEvent("work-1", "ren-1", { type: "pdf_page", page: 5 });
    items = await listHistoryItems();
    expect(items).toHaveLength(1);
    expect(items[0]?.event.locator).toEqual({ type: "pdf_page", page: 5 });

    // Incognito blocks history writes and location saves
    await updateSettings({ incognito: true });
    const blocked = await recordHistoryEvent("work-1", "ren-1", { type: "pdf_page", page: 9 });
    expect(blocked).toBe(false);
    await saveLocation("ren-1", { type: "pdf_page", page: 9 });
    expect(await getLocation("ren-1")).toBeUndefined();

    // Delete single event and clear
    await deleteHistoryEvent(items[0]!.event.id);
    expect(await listHistoryItems()).toHaveLength(0);

    await updateSettings({ incognito: false });
    await recordHistoryEvent("work-1", "ren-1", { type: "pdf_page", page: 3 });
    await clearHistory();
    expect(await listHistoryItems()).toHaveLength(0);
  });

  it("stores Komga API keys in secrets table and excludes them from default backup", async () => {
    const connector = await saveKomgaConnector({
      label: "Home Komga",
      baseUrl: "http://localhost:25600/",
      apiKey: "super-secret-komga-key",
    });

    expect(connector.baseUrl).toBe("http://localhost:25600");
    expect(connector.secretId).toBeDefined();
    expect(JSON.stringify(connector)).not.toContain("super-secret-komga-key");

    const loadedKey = await getConnectorSecret(connector.secretId);
    expect(loadedKey).toBe("super-secret-komga-key");

    const backup = await exportBackup();
    expect(JSON.stringify(backup)).not.toContain("super-secret-komga-key");
    expect(JSON.stringify(backup)).not.toContain("Home Komga");

    await deleteConnector(connector.id);
    expect(await listConnectors()).toHaveLength(0);
    expect(await getConnectorSecret(connector.secretId)).toBeUndefined();
  });

  it("exports and restores 50 works in well under 2 seconds and rejects invalid backups", async () => {
    const db = getDb();
    const now = new Date().toISOString();
    const works = Array.from({ length: 50 }, (_, i) => ({
      id: `work-${i}`,
      title: `Book ${i}`,
      sortTitle: `book ${i}`,
      authors: [],
      tags: [],
      nsfw: false,
      createdAt: now,
      updatedAt: now,
    }));
    const renditions = works.map((w, i) => ({
      id: `ren-${i}`,
      workId: w.id,
      kind: "local_pdf" as const,
      source: { fileName: `book-${i}.pdf`, mime: "application/pdf" },
      addedAt: now,
    }));

    await db.works.bulkPut(works);
    await db.renditions.bulkPut(renditions);

    const backup = await exportBackup();
    const json = JSON.stringify(backup);

    await db.works.clear();
    await db.renditions.clear();
    expect(await listWorks()).toHaveLength(0);

    const start = performance.now();
    const result = await importBackup(json);
    const elapsedMs = performance.now() - start;

    expect(result.works).toBe(50);
    expect(result.renditions).toBe(50);
    expect(elapsedMs).toBeLessThan(2000);
    expect(await listWorks()).toHaveLength(50);

    await expect(importBackup("not json")).rejects.toThrow("valid JSON");
    await expect(importBackup(JSON.stringify({ v: 99 }))).rejects.toThrow("Shelf backup format");
  });
});
