import type { Annotation, Locator, Rect } from "@/domain";
import type { OpenReaderArgs, ReaderHandle } from "../types";

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

function pageFromLocator(locator: Locator | undefined, max: number): number {
  if (locator?.type === "pdf_page" || locator?.type === "pdf_text") {
    return Math.min(Math.max(1, locator.page), max);
  }
  return 1;
}

export async function openPdf({
  file,
  container,
  initial,
  initialAnnotations = [],
  onLocation,
  onProgress,
  onSelect,
}: OpenReaderArgs): Promise<ReaderHandle> {
  const pdfjs = await loadPdfjs();
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  let pageNum = pageFromLocator(initial, pdf.numPages);
  let cancelled = false;
  let rendering = false;
  let queued: number | undefined;
  let activeAnnotations: Annotation[] = initialAnnotations;

  const wrapper = document.createElement("div");
  wrapper.className = "relative mx-auto inline-block w-full max-w-3xl";

  const canvas = document.createElement("canvas");
  canvas.className = "block h-auto w-full bg-white";

  const highlightLayer = document.createElement("div");
  highlightLayer.className = "pointer-events-none absolute inset-0 overflow-hidden";

  const textLayer = document.createElement("div");
  textLayer.className =
    "absolute inset-0 select-text overflow-hidden text-transparent selection:bg-yellow-400/35";

  wrapper.append(canvas, highlightLayer, textLayer);
  container.replaceChildren(wrapper);

  function drawHighlights(currentPage: number) {
    highlightLayer.replaceChildren();
    for (const ann of activeAnnotations) {
      if (ann.locator.type !== "pdf_text" || ann.locator.page !== currentPage) continue;
      for (const rect of ann.locator.rects) {
        const mark = document.createElement("div");
        mark.style.position = "absolute";
        mark.style.left = `${rect.x * 100}%`;
        mark.style.top = `${rect.y * 100}%`;
        mark.style.width = `${rect.w * 100}%`;
        mark.style.height = `${rect.h * 100}%`;
        mark.style.backgroundColor = ann.color ?? "rgba(250, 204, 21, 0.35)";
        mark.style.borderRadius = "2px";
        highlightLayer.appendChild(mark);
      }
    }
  }

  const handleTextSelection = () => {
    if (cancelled || !onSelect) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
    const text = selection.toString().trim();
    if (!text) return;
    const range = selection.getRangeAt(0);
    if (!textLayer.contains(range.commonAncestorContainer)) return;

    const hostRect = wrapper.getBoundingClientRect();
    if (hostRect.width <= 0 || hostRect.height <= 0) return;

    const clientRects = Array.from(range.getClientRects());
    const rects: Rect[] = clientRects
      .filter((r) => r.width > 1 && r.height > 1)
      .map((r) => ({
        x: Math.max(0, Math.min(1, (r.left - hostRect.left) / hostRect.width)),
        y: Math.max(0, Math.min(1, (r.top - hostRect.top) / hostRect.height)),
        w: Math.max(0, Math.min(1, r.width / hostRect.width)),
        h: Math.max(0, Math.min(1, r.height / hostRect.height)),
      }));

    if (rects.length === 0) return;

    onSelect({
      locator: {
        type: "pdf_text",
        page: pageNum,
        rects,
        selectedText: text,
      },
      text,
    });
  };

  textLayer.addEventListener("mouseup", handleTextSelection);
  textLayer.addEventListener("touchend", handleTextSelection);

  async function render(n: number): Promise<void> {
    if (cancelled) return;
    if (rendering) {
      queued = n;
      return;
    }
    rendering = true;
    try {
      const page = await pdf.getPage(n);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const width = Math.max(container.clientWidth, 320);
      const scale = width / base.width;
      const viewport = page.getViewport({ scale: Math.min(scale, 2.5) });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const task = page.render({ canvas, viewport });
      await task.promise;
      if (cancelled) return;

      textLayer.replaceChildren();
      try {
        const content = await page.getTextContent();
        if (!cancelled) {
          for (const item of content.items) {
            if (!("str" in item) || !item.str) continue;
            const tx = pdfjs.Util.transform(viewport.transform, item.transform);
            const fontSize = Math.hypot(tx[2] ?? 0, tx[3] ?? 0) || 12;
            const leftPct = ((tx[4] ?? 0) / viewport.width) * 100;
            const topPct = (((tx[5] ?? 0) - fontSize) / viewport.height) * 100;
            const span = document.createElement("span");
            span.textContent = item.str;
            span.style.position = "absolute";
            span.style.left = `${leftPct}%`;
            span.style.top = `${topPct}%`;
            span.style.fontSize = `${(fontSize / viewport.height) * 100}%`;
            span.style.lineHeight = "1";
            span.style.whiteSpace = "pre";
            textLayer.appendChild(span);
          }
        }
      } catch {
        // Scanned PDFs without text layer fall back cleanly to page-level notes
      }

      pageNum = n;
      drawHighlights(n);
      onLocation({ type: "pdf_page", page: n });
      onProgress({ current: n, total: pdf.numPages, unit: "page" });
    } finally {
      rendering = false;
      if (queued !== undefined && queued !== pageNum) {
        const next = queued;
        queued = undefined;
        await render(next);
      }
    }
  }

  await render(pageNum);

  return {
    async goTo(locator) {
      if (locator.type !== "pdf_page" && locator.type !== "pdf_text") return;
      await render(pageFromLocator(locator, pdf.numPages));
    },
    async next() {
      if (pageNum < pdf.numPages) await render(pageNum + 1);
    },
    async prev() {
      if (pageNum > 1) await render(pageNum - 1);
    },
    async seekPercent() {
      /* PDF uses page locators, not percent. */
    },
    renderAnnotations(nextAnnotations) {
      activeAnnotations = nextAnnotations;
      drawHighlights(pageNum);
    },
    clearSelection() {
      window.getSelection()?.removeAllRanges();
    },
    destroy() {
      cancelled = true;
      textLayer.removeEventListener("mouseup", handleTextSelection);
      textLayer.removeEventListener("touchend", handleTextSelection);
      void pdf.destroy();
      wrapper.remove();
    },
  };
}
