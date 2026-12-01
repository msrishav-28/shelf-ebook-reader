import type { AppSettings } from "@/domain";
import type { LibraryView } from "@/components/shelf/LibraryFilterSheet";
import { getDb } from "./database";

const SETTINGS_KEY = "appSettings";
const LIBRARY_VIEW_KEY = "libraryView";

const DEFAULT_SETTINGS: AppSettings = {
  downloadedOnly: false,
  incognito: false,
};

const DEFAULT_LIBRARY_VIEW: LibraryView = {
  columns: 2,
  density: "comfortable",
  sort: "alphabetical",
  filters: [],
};

const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function getSettings(): Promise<AppSettings> {
  const row = await getDb().meta.get(SETTINGS_KEY);
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(row.value) as Partial<AppSettings>;
    return {
      downloadedOnly: Boolean(parsed.downloadedOnly),
      incognito: Boolean(parsed.incognito),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = {
    downloadedOnly: patch.downloadedOnly ?? current.downloadedOnly,
    incognito: patch.incognito ?? current.incognito,
  };
  await getDb().meta.put({ key: SETTINGS_KEY, value: JSON.stringify(next) });
  notifyListeners();
  return next;
}

export async function getLibraryView(): Promise<LibraryView> {
  const row = await getDb().meta.get(LIBRARY_VIEW_KEY);
  if (!row) return { ...DEFAULT_LIBRARY_VIEW };
  try {
    const parsed = JSON.parse(row.value) as Partial<LibraryView>;
    return {
      columns: parsed.columns === 3 ? 3 : 2,
      density: parsed.density === "compact" ? "compact" : "comfortable",
      sort:
        parsed.sort === "lastRead" || parsed.sort === "added" || parsed.sort === "unread"
          ? parsed.sort
          : "alphabetical",
      filters: Array.isArray(parsed.filters)
        ? parsed.filters.filter((f): f is string => typeof f === "string")
        : [],
    };
  } catch {
    return { ...DEFAULT_LIBRARY_VIEW };
  }
}

export async function saveLibraryView(view: LibraryView): Promise<void> {
  await getDb().meta.put({ key: LIBRARY_VIEW_KEY, value: JSON.stringify(view) });
}
