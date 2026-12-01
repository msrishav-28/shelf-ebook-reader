import type { Annotation, Locator, RenditionKind } from "@/domain";

export type ReaderProgress = {
  current: number;
  total: number;
  unit: "page" | "percent";
};

export type ReaderSelection = {
  locator: Locator;
  text?: string;
};

export type OpenReaderArgs = {
  file: Blob;
  fileName: string;
  container: HTMLElement;
  initial: Locator | undefined;
  initialAnnotations?: Annotation[];
  onLocation: (locator: Locator) => void;
  onProgress: (progress: ReaderProgress) => void;
  onSelect?: (selection: ReaderSelection | null) => void;
};

export type ReaderHandle = {
  goTo: (locator: Locator) => Promise<void>;
  next: () => Promise<void>;
  prev: () => Promise<void>;
  seekPercent: (percent: number) => Promise<void>;
  renderAnnotations?: (annotations: Annotation[]) => void;
  setRegionMode?: (enabled: boolean) => void;
  clearSelection?: () => void;
  destroy: () => void;
};

export type ReaderEngine = (args: OpenReaderArgs) => Promise<ReaderHandle>;

export function defaultLocator(kind: RenditionKind): Locator {
  if (kind === "local_epub") return { type: "epub_cfi", cfi: "" };
  if (kind === "local_pdf") return { type: "pdf_page", page: 1 };
  return { type: "image_page", page: 1 };
}
