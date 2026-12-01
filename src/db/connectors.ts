import {
  sortTitleFromTitle,
  type Connector,
  type ConnectorType,
  type KavitaRenditionSource,
  type KomgaRenditionSource,
  type OpdsRenditionSource,
  type Rendition,
  type RenditionKind,
  type RenditionSource,
  type Work,
} from "@/domain";
import { getDb } from "./database";

export async function listConnectors(): Promise<Connector[]> {
  return getDb().connectors.orderBy("label").toArray();
}

export async function getConnector(id: string): Promise<Connector | undefined> {
  return getDb().connectors.get(id);
}

export async function getConnectorSecret(
  secretId: string | undefined,
): Promise<string | undefined> {
  if (!secretId) return undefined;
  const row = await getDb().secrets.get(secretId);
  return row?.value;
}

export async function saveConnector(input: {
  id?: string;
  type: ConnectorType;
  label: string;
  baseUrl: string;
  apiKey?: string;
}): Promise<Connector> {
  const db = getDb();
  const now = new Date().toISOString();
  const normalizedUrl = input.baseUrl.trim().replace(/\/+$/, "");
  const label = input.label.trim() || normalizedUrl;

  const existing = input.id ? await db.connectors.get(input.id) : undefined;
  const id = existing?.id ?? crypto.randomUUID();
  let secretId = existing?.secretId;

  const trimmedKey = input.apiKey?.trim();
  if (trimmedKey) {
    secretId = secretId ?? crypto.randomUUID();
    await db.secrets.put({
      id: secretId,
      value: trimmedKey,
      updatedAt: now,
    });
  }

  const connector: Connector = {
    id,
    type: input.type,
    baseUrl: normalizedUrl,
    label,
    ...(secretId ? { secretId } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await db.connectors.put(connector);
  return connector;
}

export async function saveKomgaConnector(input: {
  id?: string;
  label: string;
  baseUrl: string;
  apiKey?: string;
}): Promise<Connector> {
  return saveConnector({ ...input, type: "komga" });
}

export async function deleteConnector(id: string): Promise<void> {
  const db = getDb();
  const existing = await db.connectors.get(id);
  await db.transaction("rw", db.connectors, db.secrets, async () => {
    await db.connectors.delete(id);
    if (existing?.secretId) {
      await db.secrets.delete(existing.secretId);
    }
  });
}

async function createWorkWithRendition(input: {
  title: string;
  kind: RenditionKind;
  source: RenditionSource;
  authors?: string[];
  tags?: string[];
}): Promise<{ workId: string; renditionId: string }> {
  const db = getDb();
  const now = new Date().toISOString();
  const workId = crypto.randomUUID();
  const renditionId = crypto.randomUUID();

  const work: Work = {
    id: workId,
    title: input.title,
    sortTitle: sortTitleFromTitle(input.title),
    authors: input.authors ?? [],
    tags: input.tags ?? [],
    nsfw: false,
    createdAt: now,
    updatedAt: now,
  };

  const rendition: Rendition = {
    id: renditionId,
    workId,
    kind: input.kind,
    source: input.source,
    addedAt: now,
  };

  await db.transaction("rw", db.works, db.renditions, async () => {
    await db.works.put(work);
    await db.renditions.put(rendition);
  });

  return { workId, renditionId };
}

export async function ensureKomgaWork(input: {
  connectorId: string;
  seriesId: string;
  title: string;
  authors?: string[];
  tags?: string[];
}): Promise<{ workId: string; renditionId: string }> {
  const renditions = await getDb().renditions.where("kind").equals("komga_series").toArray();
  const existing = renditions.find((r) => {
    const src = r.source as Partial<KomgaRenditionSource>;
    return src.connectorId === input.connectorId && src.seriesId === input.seriesId;
  });
  if (existing) {
    return { workId: existing.workId, renditionId: existing.id };
  }
  return createWorkWithRendition({
    title: input.title,
    kind: "komga_series",
    source: {
      connectorId: input.connectorId,
      seriesId: input.seriesId,
      title: input.title,
    },
    ...(input.authors ? { authors: input.authors } : {}),
    ...(input.tags ? { tags: input.tags } : {}),
  });
}

export async function ensureKavitaWork(input: {
  connectorId: string;
  seriesId: number;
  title: string;
}): Promise<{ workId: string; renditionId: string }> {
  const renditions = await getDb().renditions.where("kind").equals("kavita_series").toArray();
  const existing = renditions.find((r) => {
    const src = r.source as Partial<KavitaRenditionSource>;
    return src.connectorId === input.connectorId && src.seriesId === input.seriesId;
  });
  if (existing) {
    return { workId: existing.workId, renditionId: existing.id };
  }
  return createWorkWithRendition({
    title: input.title,
    kind: "kavita_series",
    source: {
      connectorId: input.connectorId,
      seriesId: input.seriesId,
      title: input.title,
    },
  });
}

export async function ensureOpdsWork(input: {
  connectorId: string;
  entryId: string;
  title: string;
  href: string;
  mime: string;
  authors?: string[];
}): Promise<{ workId: string; renditionId: string }> {
  const renditions = await getDb().renditions.where("kind").equals("opds_entry").toArray();
  const existing = renditions.find((r) => {
    const src = r.source as Partial<OpdsRenditionSource>;
    return src.connectorId === input.connectorId && src.entryId === input.entryId;
  });
  if (existing) {
    return { workId: existing.workId, renditionId: existing.id };
  }
  return createWorkWithRendition({
    title: input.title,
    kind: "opds_entry",
    source: {
      connectorId: input.connectorId,
      entryId: input.entryId,
      title: input.title,
      href: input.href,
      mime: input.mime,
    },
    ...(input.authors ? { authors: input.authors } : {}),
  });
}

/**
 * Re-links an existing work to a new rendition source/kind while preserving workId,
 * reading locations, and annotations.
 */
export async function moveWorkRendition(input: {
  workId: string;
  kind: RenditionKind;
  source: RenditionSource;
}): Promise<void> {
  const db = getDb();
  const renditions = await db.renditions.where("workId").equals(input.workId).toArray();
  const primary = renditions[0];
  if (!primary) {
    throw new Error("Could not find the source record for this work.");
  }
  const now = new Date().toISOString();
  await db.transaction("rw", db.works, db.renditions, async () => {
    await db.renditions.update(primary.id, {
      kind: input.kind,
      source: input.source,
    });
    await db.works.update(input.workId, { updatedAt: now });
  });
}
