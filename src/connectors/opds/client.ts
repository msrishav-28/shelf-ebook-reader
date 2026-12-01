import { normalizeKomgaUrl, type KomgaTestResult } from "../komga/client";

export type OpdsEntry = {
  id: string;
  title: string;
  author: string;
  href: string;
  mime: string;
};

const SUPPORTED_MIMES = new Set([
  "application/epub+zip",
  "application/pdf",
  "application/vnd.comicbook+zip",
  "application/x-cbz",
]);

export function parseOpdsFeedXml(xmlText: string, baseUrl: string): OpdsEntry[] {
  if (typeof DOMParser === "undefined") {
    // Lightweight fallback parser for non-DOM test environments
    const entries: OpdsEntry[] = [];
    const entryMatches = xmlText.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
    for (const block of entryMatches) {
      const id = block.match(/<id[^>]*>([\s\S]*?)<\/id>/i)?.[1]?.trim() ?? crypto.randomUUID();
      const title = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "Untitled";
      const author = block.match(/<name[^>]*>([\s\S]*?)<\/name>/i)?.[1]?.trim() ?? "";
      const linkMatch = block.match(/<link\b([^>]*)\/?>/gi) ?? [];
      for (const linkTag of linkMatch) {
        const type = linkTag.match(/type=["']([^"']+)["']/i)?.[1] ?? "";
        const href = linkTag.match(/href=["']([^"']+)["']/i)?.[1] ?? "";
        if (href && SUPPORTED_MIMES.has(type)) {
          entries.push({
            id,
            title,
            author,
            href: new URL(href, baseUrl).toString(),
            mime: type,
          });
          break;
        }
      }
    }
    return entries;
  }

  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  const entryEls = Array.from(doc.getElementsByTagName("entry"));
  const results: OpdsEntry[] = [];

  for (const entryEl of entryEls) {
    const id = entryEl.getElementsByTagName("id")[0]?.textContent?.trim() ?? crypto.randomUUID();
    const title = entryEl.getElementsByTagName("title")[0]?.textContent?.trim() || "Untitled";
    const author =
      entryEl
        .getElementsByTagName("author")[0]
        ?.getElementsByTagName("name")[0]
        ?.textContent?.trim() ?? "";
    const links = Array.from(entryEl.getElementsByTagName("link"));
    const acq = links.find((l) => {
      const type = l.getAttribute("type") ?? "";
      return SUPPORTED_MIMES.has(type) && Boolean(l.getAttribute("href"));
    });

    if (acq) {
      const rawHref = acq.getAttribute("href") ?? "";
      const mime = acq.getAttribute("type") ?? "application/epub+zip";
      results.push({
        id,
        title,
        author,
        href: new URL(rawHref, baseUrl).toString(),
        mime,
      });
    }
  }

  return results;
}

export async function testOpdsConnection(rawUrl: string): Promise<KomgaTestResult> {
  let feedUrl: string;
  try {
    feedUrl = normalizeKomgaUrl(rawUrl);
  } catch (cause) {
    return {
      ok: false,
      kind: "invalid_url",
      message: cause instanceof Error ? cause.message : "Enter a valid OPDS feed URL.",
    };
  }

  try {
    const res = await fetch(feedUrl, {
      headers: { Accept: "application/atom+xml, application/xml, text/xml" },
    });
    if (!res.ok) {
      return {
        ok: false,
        kind: "server",
        message: `OPDS feed returned HTTP ${res.status}.`,
      };
    }
    const text = await res.text();
    const entries = parseOpdsFeedXml(text, feedUrl);
    return { ok: true, libraryCount: entries.length };
  } catch {
    return {
      ok: false,
      kind: "cors_or_network",
      message:
        "Could not reach this OPDS feed from the browser. Check that the server allows CORS for this origin.",
    };
  }
}

export async function listOpdsEntries(rawUrl: string): Promise<OpdsEntry[]> {
  const feedUrl = normalizeKomgaUrl(rawUrl);
  const res = await fetch(feedUrl, {
    headers: { Accept: "application/atom+xml, application/xml, text/xml" },
  });
  if (!res.ok) {
    throw new Error(`Could not load OPDS feed (HTTP ${res.status}).`);
  }
  const text = await res.text();
  return parseOpdsFeedXml(text, feedUrl);
}

export async function fetchOpdsPublicationBlob(href: string, mime: string): Promise<Blob> {
  const res = await fetch(href);
  if (!res.ok) {
    throw new Error(`Could not download publication from OPDS (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  return blob.type ? blob : new Blob([blob], { type: mime });
}
