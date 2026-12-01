import { fetchKavitaPageBlob, listKavitaChapters } from "@/connectors/kavita/client";
import type { Annotation, Locator } from "@/domain";
import type { ReaderHandle, ReaderProgress, ReaderSelection } from "../types";
import { createComicRegionOverlay } from "./region-overlay";

export type OpenKavitaArgs = {
  baseUrl: string;
  apiKey: string;
  seriesId: number;
  chapterId?: string;
  container: HTMLElement;
  initial: Locator | undefined;
  initialAnnotations?: Annotation[];
  onLocation: (locator: Locator) => void;
  onProgress: (progress: ReaderProgress) => void;
  onSelect?: (selection: ReaderSelection | null) => void;
};

export async function openKavitaSeries(args: OpenKavitaArgs): Promise<ReaderHandle> {
  const chapters = await listKavitaChapters(args.baseUrl, args.apiKey, args.seriesId);
  if (chapters.length === 0) {
    throw new Error("This Kavita series has no readable chapters.");
  }

  const initialChapterId =
    args.chapterId ??
    (args.initial?.type === "image_page" || args.initial?.type === "image_region"
      ? args.initial.chapterId
      : undefined) ??
    String(chapters[0]?.id ?? "");

  const activeChapter = chapters.find((c) => String(c.id) === initialChapterId) ?? chapters[0];
  if (!activeChapter) {
    throw new Error("Could not find the requested chapter.");
  }

  const totalPages = Math.max(1, activeChapter.pages);
  const chapterIdStr = String(activeChapter.id);

  const img = document.createElement("img");
  img.alt = activeChapter.title || `Chapter ${activeChapter.number ?? activeChapter.id}`;
  img.className = "block max-h-[82vh] w-auto max-w-full select-none object-contain";

  let currentPage =
    (args.initial?.type === "image_page" || args.initial?.type === "image_region") &&
    (!args.initial.chapterId || args.initial.chapterId === chapterIdStr)
      ? Math.min(Math.max(1, args.initial.page), totalPages)
      : 1;

  const regionOverlay = createComicRegionOverlay({
    img,
    container: args.container,
    ...(args.initialAnnotations ? { initialAnnotations: args.initialAnnotations } : {}),
    getPage: () => currentPage,
    getChapterId: () => chapterIdStr,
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

    const blob = await fetchKavitaPageBlob(
      args.baseUrl,
      args.apiKey,
      activeChapter.id,
      clamped - 1,
    );
    if (destroyed) return;

    revokeActiveUrl();
    activeObjectUrl = URL.createObjectURL(blob);
    img.src = activeObjectUrl;
    regionOverlay.refresh();

    args.onProgress({ current: clamped, total: totalPages, unit: "page" });
    args.onLocation({ type: "image_page", chapterId: chapterIdStr, page: clamped });
  };

  await renderPage(currentPage);

  return {
    goTo: async (locator) => {
      if (locator.type === "image_page" || locator.type === "image_region") {
        await renderPage(locator.page);
      }
    },
    next: async () => {
      if (currentPage < totalPages) await renderPage(currentPage + 1);
    },
    prev: async () => {
      if (currentPage > 1) await renderPage(currentPage - 1);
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
