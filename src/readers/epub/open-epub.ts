import { Overlayer } from "foliate-js/overlayer.js";
import type { Annotation } from "@/domain";
import type { OpenReaderArgs, ReaderHandle } from "../types";

type FoliateView = HTMLElement & {
  open: (book: File | Blob | string) => Promise<void>;
  close: () => void;
  init: (opts: { lastLocation?: string; showTextStart?: boolean }) => Promise<void>;
  goTo: (target: string | number) => Promise<unknown>;
  goToFraction: (frac: number) => Promise<void>;
  prev: () => Promise<void>;
  next: () => Promise<void>;
  getCFI: (index: number, range: Range) => string;
  addAnnotation: (
    annotation: { value: string; color?: string },
    remove?: boolean,
  ) => Promise<unknown>;
  deleteAnnotation: (annotation: { value: string }) => Promise<unknown>;
  lastLocation?: { cfi?: string; fraction?: number };
};

export async function openEpub({
  file,
  fileName,
  container,
  initial,
  initialAnnotations = [],
  onLocation,
  onProgress,
  onSelect,
}: OpenReaderArgs): Promise<ReaderHandle> {
  await import("foliate-js/view.js");
  const view = document.createElement("foliate-view") as FoliateView;
  view.style.display = "block";
  view.style.width = "100%";
  view.style.height = "100%";
  view.style.minHeight = "70vh";
  container.replaceChildren(view);

  const bookFile =
    file instanceof File ? file : new File([file], fileName, { type: "application/epub+zip" });

  let activeAnnotations: Annotation[] = initialAnnotations.filter(
    (a) => a.locator.type === "epub_cfi",
  );
  const loadedDocs = new Set<Document>();
  let destroyed = false;

  const syncOverlayAnnotations = () => {
    for (const ann of activeAnnotations) {
      if (ann.locator.type === "epub_cfi" && ann.locator.cfi) {
        void view.addAnnotation({
          value: ann.locator.cfi,
          color: ann.color ?? "#facc15",
        });
      }
    }
  };

  const onRelocate = (event: Event) => {
    const detail = (event as CustomEvent<{ cfi?: string; fraction?: number }>).detail;
    const cfi = detail.cfi ?? "";
    if (cfi.length === 0) return;
    onLocation({ type: "epub_cfi", cfi });
    const fraction = typeof detail.fraction === "number" ? detail.fraction : 0;
    onProgress({
      current: Math.round(fraction * 100),
      total: 100,
      unit: "percent",
    });
  };

  const onDrawAnnotation = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        draw: (func: unknown, opts?: Record<string, unknown>) => void;
        annotation: { value: string; color?: string };
      }>
    ).detail;
    detail.draw(Overlayer.highlight, { color: detail.annotation.color ?? "#facc15" });
  };

  const onCreateOverlay = () => {
    syncOverlayAnnotations();
  };

  const onLoad = (event: Event) => {
    const detail = (event as CustomEvent<{ doc: Document; index: number }>).detail;
    const { doc, index } = detail;
    loadedDocs.add(doc);

    const checkSelection = () => {
      if (destroyed || !onSelect) return;
      const selection = doc.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
        return;
      }
      const text = selection.toString().trim();
      if (!text) return;
      try {
        const range = selection.getRangeAt(0);
        const cfi = view.getCFI(index, range);
        if (cfi) {
          onSelect({
            locator: { type: "epub_cfi", cfi, selectedText: text },
            text,
          });
        }
      } catch {
        // Ignore transient selection ranges across node boundaries
      }
    };

    doc.addEventListener("mouseup", checkSelection);
    doc.addEventListener("touchend", checkSelection);
  };

  view.addEventListener("relocate", onRelocate);
  view.addEventListener("draw-annotation", onDrawAnnotation);
  view.addEventListener("create-overlay", onCreateOverlay);
  view.addEventListener("load", onLoad);

  await view.open(bookFile);
  const startCfi = initial?.type === "epub_cfi" && initial.cfi.length > 0 ? initial.cfi : undefined;
  if (startCfi) {
    await view.init({ lastLocation: startCfi });
  } else {
    await view.init({ showTextStart: true });
  }
  syncOverlayAnnotations();

  return {
    async goTo(locator) {
      if (locator.type !== "epub_cfi" || locator.cfi.length === 0) return;
      await view.goTo(locator.cfi);
    },
    async next() {
      await view.next();
    },
    async prev() {
      await view.prev();
    },
    async seekPercent(percent) {
      await view.goToFraction(Math.min(100, Math.max(0, percent)) / 100);
    },
    renderAnnotations(nextAnnotations) {
      const nextEpub = nextAnnotations.filter((a) => a.locator.type === "epub_cfi");
      const nextSet = new Set(
        nextEpub.map((a) => (a.locator.type === "epub_cfi" ? a.locator.cfi : "")),
      );

      for (const prev of activeAnnotations) {
        if (prev.locator.type === "epub_cfi" && !nextSet.has(prev.locator.cfi)) {
          void view.deleteAnnotation({ value: prev.locator.cfi });
        }
      }
      activeAnnotations = nextEpub;
      syncOverlayAnnotations();
    },
    clearSelection() {
      for (const doc of loadedDocs) {
        doc.getSelection()?.removeAllRanges();
      }
    },
    destroy() {
      destroyed = true;
      loadedDocs.clear();
      view.removeEventListener("relocate", onRelocate);
      view.removeEventListener("draw-annotation", onDrawAnnotation);
      view.removeEventListener("create-overlay", onCreateOverlay);
      view.removeEventListener("load", onLoad);
      view.close();
      view.remove();
    },
  };
}
