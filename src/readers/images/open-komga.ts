import { fetchKomgaPageBlob, getKomgaBookPages, listKomgaBooks } from "@/connectors/komga/client";
import type { Annotation, Locator } from "@/domain";
import type { ReaderHandle, ReaderProgress, ReaderSelection } from "../types";
import { createComicRegionOverlay } from "./region-overlay";

export type OpenKomgaArgs = {
  baseUrl: string;
  apiKey?: string;
  seriesId: string;
  chapterId?: string;
  container: HTMLElement;
  initial: Locator | undefined;
  initialAnnotations?: Annotation[];
  onLocation: (locator: Locator) => void;
  onProgress: (progress: ReaderProgress) => void;
  onSelect?: (selection: ReaderSelection | null) => void;
};

export async function openKomgaSeries(args: OpenKomgaArgs): Promise<ReaderHandle> {
  const books = await listKomgaBooks(args.baseUrl, args.apiKey, args.seriesId);
  if (books.length === 0) {
    throw new Error("This Komga series has no readable chapters.");
  }

  const initialChapterId =
    args.chapterId ??
    (args.initial?.type === "image_page" || args.initial?.type === "image_region"
      ? args.initial.chapterId
      : undefined) ??
    books[0]?.id;

  const activeBook = books.find((b) => b.id === initialChapterId) ?? books[0];
  if (!activeBook) {
    throw new Error("Could not find the requested chapter.");
  }

  const pages = await getKomgaBookPages(args.baseUrl, args.apiKey, activeBook.id);
  const totalPages = Math.max(1, pages.length);

  const img = document.createElement("img");
  img.alt = activeBook.name;
  img.className = "block max-h-[82vh] w-auto max-w-full select-none object-contain";

  let currentPage =
    (args.initial?.type === "image_page" || args.initial?.type === "image_region") &&
    (!args.initial.chapterId || args.initial.chapterId === activeBook.id)
      ? Math.min(Math.max(1, args.initial.page), totalPages)
      : 1;

  const regionOverlay = createComicRegionOverlay({
    img,
    container: args.container,
    ...(args.initialAnnotations ? { initialAnnotations: args.initialAnnotations } : {}),
    getPage: () => currentPage,
    getChapterId: () => activeBook.id,
    ...(args.onSelect ? { onSelect: args.onSelect } : {}),
  });

  let activeObjectUrl: string | null = null;
  let destroyed = false;

  const revokeActiveUrl = () => {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
  };

  const renderPage = async (page: number) => {
    const clamped = Math.min(Math.max(1, page), totalPages);
    currentPage = clamped;

    const blob = await fetchKomgaPageBlob(args.baseUrl, args.apiKey, activeBook.id, clamped);
    if (destroyed) return;

    revokeActiveUrl();
    activeObjectUrl = URL.createObjectURL(blob);
    img.src = activeObjectUrl;
    regionOverlay.refresh();

    args.onProgress({ current: clamped, total: totalPages, unit: "page" });
    args.onLocation({ type: "image_page", chapterId: activeBook.id, page: clamped });
  };

  await renderPage(currentPage);

  return {
    goTo: async (locator) => {
      if (locator.type === "image_page" || locator.type === "image_region") {
        await renderPage(locator.page);
      }
    },
    next: async () => {
      if (currentPage < totalPages) {
        await renderPage(currentPage + 1);
      }
    },
    prev: async () => {
      if (currentPage > 1) {
        await renderPage(currentPage - 1);
      }
    },
    seekPercent: async (percent) => {
      const target = Math.max(1, Math.round((percent / 100) * totalPages));
      await renderPage(target);
    },
    renderAnnotations(next) {
      regionOverlay.renderAnnotations(next);
    },
    setRegionMode(enabled) {
      regionOverlay.setRegionMode(enabled);
    },
    destroy: () => {
      destroyed = true;
      revokeActiveUrl();
      regionOverlay.destroy();
    },
  };
}
