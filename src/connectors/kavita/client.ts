import { normalizeKomgaUrl, type KomgaTestResult } from "../komga/client";

export type KavitaSeries = {
  id: number;
  name: string;
  pages?: number;
  pagesRead?: number;
  libraryId: number;
};

export type KavitaChapter = {
  id: number;
  title?: string;
  number?: string;
  pages: number;
  volumeId: number;
};

export type KavitaVolume = {
  id: number;
  name: string;
  chapters: KavitaChapter[];
};

async function authenticateKavita(baseUrl: string, apiKey: string): Promise<string> {
  const response = await fetch(
    `${baseUrl}/api/Plugin/authenticate?apiKey=${encodeURIComponent(apiKey.trim())}&pluginName=Shelf`,
    { method: "POST", headers: { Accept: "application/json" } },
  );
  if (response.status === 401 || response.status === 403) {
    throw new Error("Kavita rejected the API key.");
  }
  if (!response.ok) {
    throw new Error(`Kavita returned HTTP ${response.status}.`);
  }
  const data = (await response.json()) as { token?: string };
  if (!data.token) {
    throw new Error("Kavita did not return a session token.");
  }
  return data.token;
}

export async function testKavitaConnection(
  rawUrl: string,
  apiKey?: string,
): Promise<KomgaTestResult> {
  let baseUrl: string;
  try {
    baseUrl = normalizeKomgaUrl(rawUrl);
  } catch (cause) {
    return {
      ok: false,
      kind: "invalid_url",
      message: cause instanceof Error ? cause.message : "Enter a valid server address.",
    };
  }

  if (
    typeof window !== "undefined" &&
    window.location.protocol === "https:" &&
    baseUrl.startsWith("http://")
  ) {
    return {
      ok: false,
      kind: "mixed_content",
      message:
        "This site is loaded over HTTPS, so your browser blocks insecure http:// servers. Use https:// for Kavita.",
    };
  }

  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      kind: "auth",
      message: "Enter your Kavita API key.",
    };
  }

  try {
    const token = await authenticateKavita(baseUrl, apiKey);
    const libRes = await fetch(`${baseUrl}/api/Library/libraries`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    });
    if (!libRes.ok) {
      return {
        ok: false,
        kind: "server",
        message: `Kavita returned HTTP ${libRes.status} while listing libraries.`,
      };
    }
    const libs = (await libRes.json()) as unknown;
    return { ok: true, libraryCount: Array.isArray(libs) ? libs.length : 0 };
  } catch (cause) {
    const msg = cause instanceof Error ? cause.message : "";
    if (msg.includes("rejected")) {
      return { ok: false, kind: "auth", message: msg };
    }
    return {
      ok: false,
      kind: "cors_or_network",
      message:
        "Could not reach Kavita from the browser. Check that Kavita is running and allows this site's origin in CORS.",
    };
  }
}

export async function listKavitaSeries(rawUrl: string, apiKey: string): Promise<KavitaSeries[]> {
  const baseUrl = normalizeKomgaUrl(rawUrl);
  const token = await authenticateKavita(baseUrl, apiKey);
  const response = await fetch(`${baseUrl}/api/Series/all?PageNumber=1&PageSize=50`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    throw new Error(`Could not load series from Kavita (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as unknown;
  return Array.isArray(data) ? (data as KavitaSeries[]) : [];
}

export async function listKavitaChapters(
  rawUrl: string,
  apiKey: string,
  seriesId: number,
): Promise<KavitaChapter[]> {
  const baseUrl = normalizeKomgaUrl(rawUrl);
  const token = await authenticateKavita(baseUrl, apiKey);
  const response = await fetch(`${baseUrl}/api/Series/volumes?seriesId=${seriesId}`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`Could not load chapters from Kavita (HTTP ${response.status}).`);
  }
  const volumes = (await response.json()) as KavitaVolume[];
  if (!Array.isArray(volumes)) return [];
  return volumes.flatMap((v) => v.chapters ?? []);
}

export async function fetchKavitaPageBlob(
  rawUrl: string,
  apiKey: string,
  chapterId: number,
  pageZeroBased: number,
): Promise<Blob> {
  const baseUrl = normalizeKomgaUrl(rawUrl);
  const response = await fetch(
    `${baseUrl}/api/Reader/image?chapterId=${chapterId}&page=${pageZeroBased}&apiKey=${encodeURIComponent(apiKey.trim())}`,
  );
  if (!response.ok) {
    throw new Error(`Could not load page ${pageZeroBased + 1} from Kavita.`);
  }
  return response.blob();
}
