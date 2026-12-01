import type { CircleRole, SyncUser } from "@/sync/types";
import { getDb } from "./database";

const CIRCLE_META_KEY = "circleSession";
const CIRCLE_SECRET_ID = "circle-bearer-token";

export type CircleSession = {
  serverUrl: string;
  user: SyncUser;
  role: CircleRole;
  token: string;
};

export async function getCircleSession(): Promise<CircleSession | null> {
  const db = getDb();
  const [meta, secret] = await Promise.all([
    db.meta.get(CIRCLE_META_KEY),
    db.secrets.get(CIRCLE_SECRET_ID),
  ]);
  if (!meta || !secret) return null;
  try {
    const parsed = JSON.parse(meta.value) as {
      serverUrl: string;
      user: SyncUser;
      role: CircleRole;
    };
    return {
      serverUrl: parsed.serverUrl,
      user: parsed.user,
      role: parsed.role,
      token: secret.value,
    };
  } catch {
    return null;
  }
}

export async function saveCircleSession(session: CircleSession): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.transaction("rw", db.meta, db.secrets, async () => {
    await db.meta.put({
      key: CIRCLE_META_KEY,
      value: JSON.stringify({
        serverUrl: session.serverUrl,
        user: session.user,
        role: session.role,
      }),
    });
    await db.secrets.put({
      id: CIRCLE_SECRET_ID,
      value: session.token,
      updatedAt: now,
    });
  });
}

export async function clearCircleSession(): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.meta, db.secrets, async () => {
    await db.meta.delete(CIRCLE_META_KEY);
    await db.secrets.delete(CIRCLE_SECRET_ID);
  });
}
