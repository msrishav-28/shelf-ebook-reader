export type KomgaLibrary = {
  id: string;
  name: string;
};

export type KomgaSeries = {
  id: string;
  libraryId: string;
  name: string;
  booksCount: number;
  booksUnreadCount: number;
  metadata?: {
    title?: string;
    summary?: string;
  };
};

export type KomgaBook = {
  id: string;
  seriesId: string;
  seriesTitle: string;
  name: string;
  number: number;
  media?: {
    pagesCount?: number;
    status?: string;
  };
};

export type KomgaPage = {
  number: number;
  fileName: string;
  mediaType: string;
  width?: number;
  height?: number;
};

export type KomgaTestResult =
  | { ok: true; libraryCount: number }
  | {
      ok: false;
      kind: "invalid_url" | "mixed_content" | "auth" | "cors_or_network" | "server";
      message: string;
    };

export function normalizeKomgaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid server address, such as http://localhost:25600.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Server address must start with http:// or https://.");
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function buildHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (apiKey && apiKey.trim().length > 0) {
    headers["X-API-Key"] = apiKey.trim();
  }
  return headers;
}

export async function testKomgaConnection(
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
        "This site is loaded over HTTPS, so your browser blocks insecure http:// servers. Use https:// for your Komga server.",
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/v1/libraries`, {
      method: "GET",
      headers: buildHeaders(apiKey),
    });

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        kind: "auth",
        message: "Komga rejected the API key. Check your X-API-Key and try again.",
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        kind: "server",
        message: `Komga returned HTTP ${response.status}. Check that the URL points to your Komga server.`,
      };
    }

    const libraries = (await response.json()) as unknown;
    const count = Array.isArray(libraries) ? libraries.length : 0;
    return { ok: true, libraryCount: count };
  } catch {
    return {
      ok: false,
      kind: "cors_or_network",
      message:
        "Could not reach Komga from the browser. Check that Komga is running and allows this site's origin in its CORS settings.",
    };
  }
}

export async function listKomgaSeries(
  rawUrl: string,
  apiKey?: string,
  page = 0,
  size = 50,
): Promise<KomgaSeries[]> {
  const baseUrl = normalizeKomgaUrl(rawUrl);
  const response = await fetch(`${baseUrl}/api/v1/series?page=${page}&size=${size}`, {
    method: "GET",
    headers: buildHeaders(apiKey),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Komga rejected the API key.");
    }
    throw new Error(`Could not load series from Komga (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as { content?: KomgaSeries[] };
  return Array.isArray(data.content) ? data.content : [];
}

export async function listKomgaBooks(
  rawUrl: string,
  apiKey: string | undefined,
  seriesId: string,
): Promise<KomgaBook[]> {
  const baseUrl = normalizeKomgaUrl(rawUrl);
  const response = await fetch(
    `${baseUrl}/api/v1/series/${encodeURIComponent(seriesId)}/books?unpaged=true`,
    {
      method: "GET",
      headers: buildHeaders(apiKey),
    },
  );
  if (!response.ok) {
    throw new Error(`Could not load chapters from Komga (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as { content?: KomgaBook[] };
  return Array.isArray(data.content) ? data.content : [];
}

export async function getKomgaBookPages(
  rawUrl: string,
  apiKey: string | undefined,
  bookId: string,
): Promise<KomgaPage[]> {
  const baseUrl = normalizeKomgaUrl(rawUrl);
  const response = await fetch(`${baseUrl}/api/v1/books/${encodeURIComponent(bookId)}/pages`, {
    method: "GET",
    headers: buildHeaders(apiKey),
  });
  if (!response.ok) {
    throw new Error(`Could not load page list from Komga (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as unknown;
  return Array.isArray(data) ? (data as KomgaPage[]) : [];
}

export async function fetchKomgaPageBlob(
  rawUrl: string,
  apiKey: string | undefined,
  bookId: string,
  pageNumber: number,
): Promise<Blob> {
  const baseUrl = normalizeKomgaUrl(rawUrl);
  const headers: Record<string, string> = {};
  if (apiKey && apiKey.trim().length > 0) {
    headers["X-API-Key"] = apiKey.trim();
  }
  const response = await fetch(
    `${baseUrl}/api/v1/books/${encodeURIComponent(bookId)}/pages/${pageNumber}`,
    {
      method: "GET",
      headers,
    },
  );
  if (!response.ok) {
    throw new Error(`Could not load page ${pageNumber} from Komga.`);
  }
  return response.blob();
}
