import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "bun:test";

const idb = new IDBFactory();
(globalThis as Record<string, unknown>)["indexedDB"] = idb;
(globalThis as Record<string, unknown>)["IDBKeyRange"] = IDBKeyRange;
Dexie.dependencies.indexedDB = idb;
Dexie.dependencies.IDBKeyRange = IDBKeyRange;

import { parseOpdsFeedXml } from "@/connectors/opds/client";
import {
  createAnnotation,
  ensureKavitaWork,
  ensureOpdsWork,
  getDb,
  getLocation,
  getPrimaryRendition,
  listAnnotationsForWork,
  moveWorkRendition,
  resetDbInstanceForTesting,
  saveConnector,
  saveLocation,
} from "@/db";

describe("Phase 4: Kavita, OPDS, and Move work identity", () => {
  beforeEach(async () => {
    resetDbInstanceForTesting();
    const db = getDb();
    await db.open();
    await Promise.all([
      db.works.clear(),
      db.renditions.clear(),
      db.locations.clear(),
      db.annotations.clear(),
      db.connectors.clear(),
      db.secrets.clear(),
      db.meta.clear(),
    ]);
  });

  it("parses OPDS Atom feeds and resolves relative acquisition links", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <id>urn:book:1</id>
          <title>Public Domain Novel</title>
          <author><name>Jane Author</name></author>
          <link rel="http://opds-spec.org/acquisition" type="application/epub+zip" href="/books/1.epub" />
        </entry>
        <entry>
          <id>urn:book:2</id>
          <title>Unsupported Format</title>
          <link rel="http://opds-spec.org/acquisition" type="text/plain" href="/books/2.txt" />
        </entry>
      </feed>`;

    const entries = parseOpdsFeedXml(xml, "https://catalog.example.com/opds");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      id: "urn:book:1",
      title: "Public Domain Novel",
      author: "Jane Author",
      href: "https://catalog.example.com/books/1.epub",
      mime: "application/epub+zip",
    });
  });

  it("creates Kavita and OPDS works and preserves progress + notes when moving a work", async () => {
    const kavita = await saveConnector({
      type: "kavita",
      label: "Home Kavita",
      baseUrl: "http://localhost:5000",
      apiKey: "kavita-secret-key",
    });
    const opds = await saveConnector({
      type: "opds",
      label: "Standard Ebooks",
      baseUrl: "https://catalog.example.com/opds",
    });

    const kavitaWork = await ensureKavitaWork({
      connectorId: kavita.id,
      seriesId: 42,
      title: "My Kavita Series",
    });
    const opdsWork = await ensureOpdsWork({
      connectorId: opds.id,
      entryId: "urn:book:1",
      title: "Public Domain Novel",
      href: "https://catalog.example.com/books/1.epub",
      mime: "application/epub+zip",
    });

    expect(kavitaWork.workId).not.toBe(opdsWork.workId);

    // Save progress and note on opdsWork, then move it to Kavita
    await saveLocation(opdsWork.renditionId, { type: "epub_cfi", cfi: "epubcfi(/6/4!/4/2)" });
    await createAnnotation({
      workId: opdsWork.workId,
      renditionId: opdsWork.renditionId,
      kind: "note",
      locator: { type: "epub_cfi", cfi: "epubcfi(/6/4!/4/2)" },
      body: "Keep this note after move",
    });

    await moveWorkRendition({
      workId: opdsWork.workId,
      kind: "kavita_series",
      source: {
        connectorId: kavita.id,
        seriesId: 99,
        title: "Public Domain Novel",
      },
    });

    const movedRendition = await getPrimaryRendition(opdsWork.workId);
    expect(movedRendition?.kind).toBe("kavita_series");
    expect(await getLocation(opdsWork.renditionId)).toBeDefined();
    expect(await listAnnotationsForWork(opdsWork.workId)).toHaveLength(1);
  });
});
