import {
  LOCAL_USER_ID,
  type HistoryEvent,
  type Locator,
  type Rendition,
  type Work,
} from "@/domain";
import { getDb } from "./database";
import { getSettings } from "./settings";

export type HistoryItem = {
  event: HistoryEvent;
  work: Work;
  rendition: Rendition | undefined;
};

/**
 * Records or updates the reading history event for a work/rendition on the current UTC day.
 * Skips writing when Incognito mode is enabled.
 */
export async function recordHistoryEvent(
  workId: string,
  renditionId: string,
  locator: Locator,
): Promise<boolean> {
  const settings = await getSettings();
  if (settings.incognito) {
    return false;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const todayPrefix = now.slice(0, 10);

  const existingForWork = await db.history.where("workId").equals(workId).toArray();
  const sameDay = existingForWork.find(
    (entry) =>
      entry.userId === LOCAL_USER_ID &&
      entry.renditionId === renditionId &&
      entry.at.slice(0, 10) === todayPrefix,
  );

  if (sameDay) {
    await db.history.update(sameDay.id, { locator, at: now });
    return true;
  }

  const event: HistoryEvent = {
    id: crypto.randomUUID(),
    userId: LOCAL_USER_ID,
    workId,
    renditionId,
    locator,
    at: now,
  };
  await db.history.put(event);
  return true;
}

export async function listHistoryItems(): Promise<HistoryItem[]> {
  const db = getDb();
  const events = await db.history.orderBy("at").reverse().toArray();
  const items: HistoryItem[] = [];

  for (const event of events) {
    const work = await db.works.get(event.workId);
    if (!work) continue;
    const rendition = await db.renditions.get(event.renditionId);
    items.push({ event, work, rendition });
  }

  return items;
}

export async function deleteHistoryEvent(id: string): Promise<void> {
  await getDb().history.delete(id);
}

export async function clearHistory(): Promise<void> {
  await getDb().history.clear();
}
