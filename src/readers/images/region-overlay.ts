import type { Annotation, Locator, Rect } from "@/domain";
import type { ReaderSelection } from "../types";

export function createComicRegionOverlay(opts: {
  img: HTMLImageElement;
  container: HTMLElement;
  initialAnnotations?: Annotation[];
  getPage: () => number;
  getChapterId?: () => string | undefined;
  onSelect?: (selection: ReaderSelection | null) => void;
}) {
  const wrapper = document.createElement("div");
  wrapper.className = "relative mx-auto inline-block max-w-3xl";

  const overlay = document.createElement("div");
  overlay.className = "pointer-events-none absolute inset-0 overflow-hidden";

  const drawLayer = document.createElement("div");
  drawLayer.className = "pointer-events-none absolute inset-0 hidden cursor-crosshair touch-none";

  const previewBox = document.createElement("div");
  previewBox.className =
    "pointer-events-none absolute hidden rounded border-2 border-primary bg-primary/20";
  drawLayer.appendChild(previewBox);

  wrapper.append(opts.img, overlay, drawLayer);
  opts.container.replaceChildren(wrapper);

  let activeAnnotations: Annotation[] = opts.initialAnnotations ?? [];
  let startPoint: { x: number; y: number } | null = null;

  function renderPins() {
    overlay.replaceChildren();
    const currentPage = opts.getPage();
    const currentChapter = opts.getChapterId?.();

    for (const ann of activeAnnotations) {
      if (ann.locator.type !== "image_region") continue;
      if (ann.locator.page !== currentPage) continue;
      if (currentChapter && ann.locator.chapterId && ann.locator.chapterId !== currentChapter) {
        continue;
      }

      const { rect } = ann.locator;
      const box = document.createElement("div");
      box.style.position = "absolute";
      box.style.left = `${rect.x * 100}%`;
      box.style.top = `${rect.y * 100}%`;
      box.style.width = `${rect.w * 100}%`;
      box.style.height = `${rect.h * 100}%`;
      box.style.border = `2px solid ${ann.color ?? "#3b82f6"}`;
      box.style.backgroundColor = "rgba(59, 130, 246, 0.18)";
      box.style.borderRadius = "4px";
      overlay.appendChild(box);
    }
  }

  function toNormalized(clientX: number, clientY: number): { x: number; y: number } {
    const bounds = wrapper.getBoundingClientRect();
    const x = bounds.width > 0 ? (clientX - bounds.left) / bounds.width : 0;
    const y = bounds.height > 0 ? (clientY - bounds.top) / bounds.height : 0;
    return {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
    };
  }

  function makeRect(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    return { x, y, w, h };
  }

  const onPointerDown = (e: PointerEvent) => {
    startPoint = toNormalized(e.clientX, e.clientY);
    drawLayer.setPointerCapture(e.pointerId);
    previewBox.style.left = `${startPoint.x * 100}%`;
    previewBox.style.top = `${startPoint.y * 100}%`;
    previewBox.style.width = "0%";
    previewBox.style.height = "0%";
    previewBox.classList.remove("hidden");
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!startPoint) return;
    const current = toNormalized(e.clientX, e.clientY);
    const rect = makeRect(startPoint, current);
    previewBox.style.left = `${rect.x * 100}%`;
    previewBox.style.top = `${rect.y * 100}%`;
    previewBox.style.width = `${rect.w * 100}%`;
    previewBox.style.height = `${rect.h * 100}%`;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!startPoint) return;
    const endPoint = toNormalized(e.clientX, e.clientY);
    const rect = makeRect(startPoint, endPoint);
    startPoint = null;
    previewBox.classList.add("hidden");

    const finalRect: Rect =
      rect.w < 0.02 || rect.h < 0.02
        ? {
            x: Math.max(0, Math.min(0.9, endPoint.x - 0.05)),
            y: Math.max(0, Math.min(0.9, endPoint.y - 0.05)),
            w: 0.1,
            h: 0.1,
          }
        : rect;

    const chapterId = opts.getChapterId?.();
    const locator: Locator = {
      type: "image_region",
      ...(chapterId ? { chapterId } : {}),
      page: opts.getPage(),
      rect: finalRect,
    };
    opts.onSelect?.({ locator });
  };

  drawLayer.addEventListener("pointerdown", onPointerDown);
  drawLayer.addEventListener("pointermove", onPointerMove);
  drawLayer.addEventListener("pointerup", onPointerUp);

  return {
    renderAnnotations(next: Annotation[]) {
      activeAnnotations = next;
      renderPins();
    },
    refresh() {
      renderPins();
    },
    setRegionMode(enabled: boolean) {
      if (enabled) {
        drawLayer.classList.remove("hidden", "pointer-events-none");
        drawLayer.classList.add("pointer-events-auto");
      } else {
        drawLayer.classList.add("hidden", "pointer-events-none");
        drawLayer.classList.remove("pointer-events-auto");
        previewBox.classList.add("hidden");
        startPoint = null;
      }
    },
    destroy() {
      drawLayer.removeEventListener("pointerdown", onPointerDown);
      drawLayer.removeEventListener("pointermove", onPointerMove);
      drawLayer.removeEventListener("pointerup", onPointerUp);
      wrapper.remove();
    },
  };
}
