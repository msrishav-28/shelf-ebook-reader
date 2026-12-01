import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Highlighter,
  ImagePlus,
  MessageSquarePlus,
  Mic,
  Square,
  StickyNote,
  Trash2,
} from "lucide-react";
import {
  createAnnotation,
  deleteAnnotation,
  getConnector,
  getConnectorSecret,
  getFileBlob,
  getLocation,
  getPrimaryRendition,
  getWork,
  IncognitoConfirmationError,
  listAnnotationsForWork,
  recordHistoryEvent,
  saveMediaAsset,
  scheduleLocationSave,
} from "@/db";
import {
  isKavitaSource,
  isKomgaSource,
  isOpdsSource,
  kindFromFile,
  type Annotation,
  type AnnotationKind,
  type LocalRenditionKind,
  type Locator,
  type Rendition,
  type Work,
} from "@/domain";
import { AnnotationMediaPreview } from "@/components/shelf/AnnotationMediaPreview";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fetchOpdsPublicationBlob } from "@/connectors/opds/client";
import { downscaleImageFile, MAX_VOICE_DURATION_MS } from "@/lib/media-processing";
import { openKavitaSeries } from "@/readers/images/open-kavita";
import { openKomgaSeries } from "@/readers/images/open-komga";
import { openReader, type ReaderHandle, type ReaderProgress } from "@/readers/open";
import type { ReaderSelection } from "@/readers/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/reader/$workId")({
  validateSearch: (search: Record<string, unknown>): { chapterId?: string } => {
    return typeof search["chapterId"] === "string" ? { chapterId: search["chapterId"] } : {};
  },
  head: () => ({
    meta: [
      { title: "Reader — Shelf" },
      {
        name: "description",
        content: "Distraction-free reading with tap zones, page slider and hidden chrome.",
      },
      { property: "og:title", content: "Reader — Shelf" },
      {
        property: "og:description",
        content: "Read comics, books and PDFs with chrome that gets out of the way.",
      },
    ],
  }),
  component: ReaderScreen,
});

type Loaded =
  | {
      kind: "local";
      localKind: LocalRenditionKind;
      work: Work;
      rendition: Rendition;
      blob: Blob;
      fileName: string;
      initial: Locator | undefined;
    }
  | {
      kind: "komga";
      work: Work;
      rendition: Rendition;
      baseUrl: string;
      apiKey?: string;
      seriesId: string;
      chapterId?: string;
      initial: Locator | undefined;
    }
  | {
      kind: "kavita";
      work: Work;
      rendition: Rendition;
      baseUrl: string;
      apiKey: string;
      seriesId: number;
      chapterId?: string;
      initial: Locator | undefined;
    };

type PendingAnnotation = {
  kind: AnnotationKind;
  locator: Locator;
  body?: string;
  mediaAssetId?: string;
};

function describeAnnotationLocation(locator: Locator): string {
  if (locator.type === "pdf_page") return `Page ${locator.page}`;
  if (locator.type === "pdf_text") return `Page ${locator.page} · Highlight`;
  if (locator.type === "epub_cfi") return "EPUB passage";
  if (locator.type === "image_region") return `Page ${locator.page} · Region`;
  return `Page ${locator.page}`;
}

function getSelectedExcerpt(locator: Locator): string | undefined {
  if (locator.type === "epub_cfi" || locator.type === "pdf_text") {
    return locator.selectedText;
  }
  return undefined;
}

function ReaderScreen() {
  const { workId } = Route.useParams();
  const { chapterId } = Route.useSearch();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chrome, setChrome] = useState(true);
  const [progress, setProgress] = useState<ReaderProgress>({ current: 1, total: 1, unit: "page" });

  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [notesOpen, setNotesOpen] = useState(false);
  const [selection, setSelection] = useState<ReaderSelection | null>(null);
  const [regionMode, setRegionMode] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerLocator, setComposerLocator] = useState<Locator | null>(null);
  const [composerMode, setComposerMode] = useState<"note" | "voice" | "image">("note");
  const [noteBody, setNoteBody] = useState("");
  const [savingMedia, setSavingMedia] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);

  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [incognitoPrompt, setIncognitoPrompt] = useState<PendingAnnotation | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<ReaderHandle | null>(null);

  const refreshAnnotations = useCallback(async () => {
    const rows = await listAnnotationsForWork(workId);
    setAnnotations(rows);
    handleRef.current?.renderAnnotations?.(rows);
  }, [workId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const work = await getWork(workId);
        const rendition = await getPrimaryRendition(workId);
        if (!work || !rendition) {
          if (!cancelled) setError("This work is not in your library.");
          return;
        }
        const [location, existingAnnotations] = await Promise.all([
          getLocation(rendition.id),
          listAnnotationsForWork(workId),
        ]);
        if (cancelled) return;
        setAnnotations(existingAnnotations);

        if (rendition.kind === "komga_series" && isKomgaSource(rendition.source)) {
          const connector = await getConnector(rendition.source.connectorId);
          if (!connector) {
            if (!cancelled) setError("The Komga server for this work is no longer configured.");
            return;
          }
          const apiKey = await getConnectorSecret(connector.secretId);
          if (cancelled) return;
          setLoaded({
            kind: "komga",
            work,
            rendition,
            baseUrl: connector.baseUrl,
            ...(apiKey ? { apiKey } : {}),
            seriesId: rendition.source.seriesId,
            ...(chapterId ? { chapterId } : {}),
            initial: location?.locator,
          });
          return;
        }

        if (rendition.kind === "kavita_series" && isKavitaSource(rendition.source)) {
          const connector = await getConnector(rendition.source.connectorId);
          const apiKey = connector ? await getConnectorSecret(connector.secretId) : undefined;
          if (!connector || !apiKey) {
            if (!cancelled) setError("The Kavita server or API key is no longer configured.");
            return;
          }
          if (cancelled) return;
          setLoaded({
            kind: "kavita",
            work,
            rendition,
            baseUrl: connector.baseUrl,
            apiKey,
            seriesId: rendition.source.seriesId,
            ...(chapterId ? { chapterId } : {}),
            initial: location?.locator,
          });
          return;
        }

        if (rendition.kind === "opds_entry" && isOpdsSource(rendition.source)) {
          const opdsBlob = await fetchOpdsPublicationBlob(
            rendition.source.href,
            rendition.source.mime,
          );
          const detected = kindFromFile({
            name: rendition.source.href,
            type: rendition.source.mime,
          });
          if (
            !detected ||
            detected === "komga_series" ||
            detected === "kavita_series" ||
            detected === "opds_entry"
          ) {
            if (!cancelled) setError("This OPDS file format cannot be opened.");
            return;
          }
          if (cancelled) return;
          setLoaded({
            kind: "local",
            localKind: detected,
            work,
            rendition,
            blob: opdsBlob,
            fileName: rendition.source.title,
            initial: location?.locator,
          });
          return;
        }

        const blob = await getFileBlob(rendition.id);
        if (!blob) {
          if (!cancelled) setError("The file for this work is missing.");
          return;
        }
        if (cancelled) return;
        const fileName =
          isKomgaSource(rendition.source) ||
          isKavitaSource(rendition.source) ||
          isOpdsSource(rendition.source)
            ? rendition.source.title
            : rendition.source.fileName;
        const localKind: LocalRenditionKind =
          rendition.kind === "local_pdf" ||
          rendition.kind === "local_epub" ||
          rendition.kind === "local_cbz"
            ? rendition.kind
            : "local_images";
        setLoaded({
          kind: "local",
          localKind,
          work,
          rendition,
          blob,
          fileName,
          initial: location?.locator,
        });
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "This file could not be opened.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chapterId, workId]);

  useEffect(() => {
    const el = hostRef.current;
    if (!loaded || !el) return;
    let dead = false;

    const handleLocation = (locator: Locator) => {
      scheduleLocationSave(loaded.rendition.id, locator);
      void recordHistoryEvent(loaded.work.id, loaded.rendition.id, locator);
    };

    const handleSelect = (nextSelection: ReaderSelection | null) => {
      if (dead) return;
      setSelection(nextSelection);
      if (nextSelection?.locator.type === "image_region") {
        setRegionMode(false);
        handleRef.current?.setRegionMode?.(false);
        openNoteComposer(nextSelection.locator, "note");
      }
    };

    const openPromise =
      loaded.kind === "komga"
        ? openKomgaSeries({
            baseUrl: loaded.baseUrl,
            ...(loaded.apiKey ? { apiKey: loaded.apiKey } : {}),
            seriesId: loaded.seriesId,
            ...(loaded.chapterId ? { chapterId: loaded.chapterId } : {}),
            container: el,
            initial: loaded.initial,
            initialAnnotations: annotations,
            onLocation: handleLocation,
            onProgress: setProgress,
            onSelect: handleSelect,
          })
        : loaded.kind === "kavita"
          ? openKavitaSeries({
              baseUrl: loaded.baseUrl,
              apiKey: loaded.apiKey,
              seriesId: loaded.seriesId,
              ...(loaded.chapterId ? { chapterId: loaded.chapterId } : {}),
              container: el,
              initial: loaded.initial,
              initialAnnotations: annotations,
              onLocation: handleLocation,
              onProgress: setProgress,
              onSelect: handleSelect,
            })
          : openReader(loaded.localKind, {
              file: loaded.blob,
              fileName: loaded.fileName,
              container: el,
              initial: loaded.initial,
              initialAnnotations: annotations,
              onLocation: handleLocation,
              onProgress: setProgress,
              onSelect: handleSelect,
            });

    void openPromise
      .then((handle) => {
        if (dead) {
          handle.destroy();
          return;
        }
        handleRef.current = handle;
      })
      .catch((cause: unknown) => {
        if (!dead) {
          setError(cause instanceof Error ? cause.message : "This file could not be opened.");
        }
      });

    return () => {
      dead = true;
      handleRef.current?.destroy();
      handleRef.current = null;
    };
    // Intentionally only re-open the reader when `loaded` changes; annotation updates use renderAnnotations().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const stopRecordingCleanup = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  useEffect(() => {
    return () => {
      stopRecordingCleanup();
    };
  }, []);

  const saveAnnotation = async (
    pending: PendingAnnotation,
    allowInIncognito = false,
  ): Promise<boolean> => {
    if (!loaded) return false;
    try {
      await createAnnotation(
        {
          workId: loaded.work.id,
          renditionId: loaded.rendition.id,
          kind: pending.kind,
          locator: pending.locator,
          ...(pending.body ? { body: pending.body } : {}),
          ...(pending.mediaAssetId ? { mediaAssetId: pending.mediaAssetId } : {}),
        },
        { allowInIncognito },
      );
      await refreshAnnotations();
      setSelection(null);
      handleRef.current?.clearSelection?.();
      toast.success(pending.kind === "highlight" ? "Highlight saved." : "Note saved.");
      return true;
    } catch (cause) {
      if (cause instanceof IncognitoConfirmationError) {
        setIncognitoPrompt(pending);
        return false;
      }
      toast.error(cause instanceof Error ? cause.message : "Could not save note.");
      return false;
    }
  };

  const handleHighlightSelection = async () => {
    if (!selection) return;
    await saveAnnotation({
      kind: "highlight",
      locator: selection.locator,
    });
  };

  function openNoteComposer(locator: Locator, mode: "note" | "voice" | "image" = "note") {
    stopRecordingCleanup();
    setComposerLocator(locator);
    setComposerMode(mode);
    setNoteBody("");
    setRecordedBlob(null);
    setRecordedDurationMs(0);
    setRecordSeconds(0);
    setSelectedImage(null);
    setComposerOpen(true);
  }

  const startVoiceRecording = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recordStartRef.current = Date.now();
      setRecordedBlob(null);
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const elapsed = Date.now() - recordStartRef.current;
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        setRecordedBlob(blob);
        setRecordedDurationMs(elapsed);
        setRecording(false);
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);

      recordTimerRef.current = setInterval(() => {
        const elapsed = Date.now() - recordStartRef.current;
        setRecordSeconds(Math.min(30, Math.floor(elapsed / 1000)));
        if (elapsed >= MAX_VOICE_DURATION_MS) {
          recorder.stop();
        }
      }, 250);
    } catch {
      toast.error("Could not access the microphone. Check browser permissions.");
    }
  };

  const handleSaveComposer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerLocator) return;

    setSavingMedia(true);
    try {
      let mediaAssetId: string | undefined;
      if (composerMode === "voice") {
        if (!recordedBlob) {
          toast.error("Record a voice note first.");
          return;
        }
        const asset = await saveMediaAsset({
          kind: "audio",
          blob: recordedBlob,
          mime: recordedBlob.type || "audio/webm",
          durationMs: recordedDurationMs,
        });
        mediaAssetId = asset.id;
      } else if (composerMode === "image") {
        if (!selectedImage) {
          toast.error("Choose a photo first.");
          return;
        }
        const resized = await downscaleImageFile(selectedImage);
        const asset = await saveMediaAsset({
          kind: "image",
          blob: resized.blob,
          mime: resized.mime,
        });
        mediaAssetId = asset.id;
      } else if (!noteBody.trim()) {
        return;
      }

      const ok = await saveAnnotation({
        kind: composerMode,
        locator: composerLocator,
        ...(noteBody.trim() ? { body: noteBody.trim() } : {}),
        ...(mediaAssetId ? { mediaAssetId } : {}),
      });
      if (ok) {
        setComposerOpen(false);
        setComposerLocator(null);
        setNoteBody("");
        setRecordedBlob(null);
        setSelectedImage(null);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not save media note.");
    } finally {
      setSavingMedia(false);
    }
  };

  const handleOpenPageNote = () => {
    if (!loaded) return;
    const locator: Locator =
      loaded.rendition.kind === "local_pdf"
        ? { type: "pdf_page", page: progress.current }
        : {
            type: "image_page",
            ...(loaded.kind === "komga" && loaded.chapterId ? { chapterId: loaded.chapterId } : {}),
            page: progress.current,
          };
    openNoteComposer(locator, "note");
  };

  const toggleRegionMode = () => {
    const next = !regionMode;
    setRegionMode(next);
    handleRef.current?.setRegionMode?.(next);
    if (next) {
      toast.message("Drag on the comic page to pin a region.");
    }
  };

  const handleDeleteAnnotation = async (id: string) => {
    try {
      await deleteAnnotation(id);
      await refreshAnnotations();
      toast.success("Note removed.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not remove note.");
    }
  };

  const handleJumpToAnnotation = async (ann: Annotation) => {
    setNotesOpen(false);
    await handleRef.current?.goTo(ann.locator);
  };

  const work = loaded?.work;
  const isEpub = loaded?.kind === "local" && loaded.localKind === "local_epub";
  const isPdf = loaded?.kind === "local" && loaded.localKind === "local_pdf";
  const isComic =
    loaded?.kind === "komga" ||
    loaded?.kind === "kavita" ||
    (loaded?.kind === "local" &&
      (loaded.localKind === "local_cbz" || loaded.localKind === "local_images"));
  const subtitle = loaded
    ? loaded.kind === "komga"
      ? "Komga"
      : loaded.kind === "kavita"
        ? "Kavita"
        : loaded.fileName
    : undefined;

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-sm text-muted-foreground">{error}</p>
        <Link to="/" className="text-sm text-primary">
          Back to library
        </Link>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-background">
      <div className="mx-auto flex min-h-screen max-w-3xl items-center justify-center px-2 py-16">
        <div ref={hostRef} className="flex w-full justify-center" />
      </div>

      {!isEpub && !regionMode ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex justify-between">
          <button
            type="button"
            aria-label="Previous page"
            onClick={() => void handleRef.current?.prev()}
            className="pointer-events-auto h-full w-1/6"
          />
          {!isPdf ? (
            <button
              type="button"
              aria-label="Toggle controls"
              onClick={() => setChrome((c) => !c)}
              className="pointer-events-auto h-full flex-1"
            />
          ) : (
            <div className="h-full flex-1" />
          )}
          <button
            type="button"
            aria-label="Next page"
            onClick={() => void handleRef.current?.next()}
            className="pointer-events-auto h-full w-1/6"
          />
        </div>
      ) : null}

      {selection && selection.locator.type !== "image_region" ? (
        <div className="fixed inset-x-0 bottom-16 z-30 flex justify-center px-4">
          <div className="flex items-center gap-2 rounded-full border border-border bg-elevated px-3 py-1.5 shadow-lg">
            <button
              type="button"
              onClick={() => void handleHighlightSelection()}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
            >
              <Highlighter className="size-3.5" />
              Highlight
            </button>
            <button
              type="button"
              onClick={() => openNoteComposer(selection.locator, "note")}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
            >
              <MessageSquarePlus className="size-3.5" />
              Add note
            </button>
            <button
              type="button"
              onClick={() => {
                setSelection(null);
                handleRef.current?.clearSelection?.();
              }}
              className="px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <header
        className={cn(
          "fixed inset-x-0 top-0 z-20 flex items-center gap-2 border-b border-border bg-background/95 px-2 py-2 backdrop-blur transition-opacity",
          chrome ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <Link
          to="/series/$workId"
          params={{ workId }}
          aria-label="Back to series"
          className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">{work?.title ?? "Reader"}</p>
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {isComic ? (
          <button
            type="button"
            aria-label="Pin region"
            onClick={toggleRegionMode}
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-full transition-colors",
              regionMode
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Crosshair className="size-5" />
          </button>
        ) : null}
        {isPdf || isComic ? (
          <button
            type="button"
            aria-label="Add page note"
            onClick={handleOpenPageNote}
            className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <MessageSquarePlus className="size-5" />
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Notes and highlights"
          onClick={() => setNotesOpen(true)}
          className="relative grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <StickyNote className="size-5" />
          {annotations.length > 0 ? (
            <span className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {annotations.length}
            </span>
          ) : null}
        </button>
      </header>

      <footer
        className={cn(
          "fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-3 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] backdrop-blur transition-opacity",
          chrome ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <ChevronLeft className="size-5 shrink-0 text-muted-foreground" />
          <input
            type="range"
            min={progress.unit === "page" ? 1 : 0}
            max={progress.total}
            value={progress.current}
            aria-label={progress.unit === "page" ? "Page" : "Place in book"}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (progress.unit === "percent") {
                void handleRef.current?.seekPercent(value);
                return;
              }
              const kind = loaded?.rendition.kind;
              if (kind === "local_pdf") {
                void handleRef.current?.goTo({ type: "pdf_page", page: value });
              } else {
                void handleRef.current?.goTo({
                  type: "image_page",
                  ...(loaded?.kind === "komga" && loaded.chapterId
                    ? { chapterId: loaded.chapterId }
                    : {}),
                  page: value,
                });
              }
            }}
            className="h-1 flex-1 appearance-none rounded-full bg-muted accent-primary"
          />
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
          <span className="w-14 shrink-0 text-right text-xs text-muted-foreground">
            {progress.unit === "page"
              ? `${progress.current} / ${progress.total}`
              : `${progress.current}%`}
          </span>
        </div>
      </footer>

      <Sheet open={notesOpen} onOpenChange={setNotesOpen}>
        <SheetContent side="right" className="w-full border-border bg-elevated sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Notes &amp; Highlights</SheetTitle>
          </SheetHeader>
          <div className="mt-4 space-y-3 overflow-y-auto pb-8">
            {annotations.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No highlights or notes yet. Select text in an EPUB or PDF, pin a comic region, or
                tap the note button.
              </p>
            ) : (
              annotations.map((ann) => {
                const excerpt = getSelectedExcerpt(ann.locator);
                return (
                  <div key={ann.id} className="rounded-md border border-border bg-card p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleJumpToAnnotation(ann)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="text-xs font-medium text-primary">
                          {describeAnnotationLocation(ann.locator)} · Me
                        </p>
                        {excerpt ? (
                          <p className="mt-1 line-clamp-3 border-l-2 border-primary/60 pl-2 text-xs text-muted-foreground italic">
                            &ldquo;{excerpt}&rdquo;
                          </p>
                        ) : null}
                        {ann.body ? (
                          <p className="mt-1.5 text-sm text-foreground">{ann.body}</p>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        aria-label="Delete note"
                        onClick={() => void handleDeleteAnnotation(ann.id)}
                        className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    {ann.mediaAssetId && (ann.kind === "voice" || ann.kind === "image") ? (
                      <AnnotationMediaPreview assetId={ann.mediaAssetId} kind={ann.kind} />
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog
        open={composerOpen}
        onOpenChange={(open) => {
          if (!open) stopRecordingCleanup();
          setComposerOpen(open);
        }}
      >
        <DialogContent className="border-border bg-elevated sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add note</DialogTitle>
          </DialogHeader>
          <div className="flex gap-2">
            {(
              [
                { id: "note", label: "Text", icon: <MessageSquarePlus className="size-3.5" /> },
                { id: "voice", label: "Voice (≤30s)", icon: <Mic className="size-3.5" /> },
                { id: "image", label: "Photo", icon: <ImagePlus className="size-3.5" /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setComposerMode(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium",
                  composerMode === tab.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={(e) => void handleSaveComposer(e)} className="space-y-3">
            {composerLocator && getSelectedExcerpt(composerLocator) ? (
              <p className="line-clamp-3 border-l-2 border-primary/60 pl-2 text-xs text-muted-foreground italic">
                &ldquo;{getSelectedExcerpt(composerLocator)}&rdquo;
              </p>
            ) : null}

            {composerMode === "voice" ? (
              <div className="space-y-2 rounded-md border border-border bg-card p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">
                    {recording
                      ? `Recording… ${recordSeconds}s / 30s`
                      : recordedBlob
                        ? `Recorded (${Math.max(1, Math.round(recordedDurationMs / 1000))}s)`
                        : "Tap Record to capture up to 30 seconds"}
                  </span>
                  {recording ? (
                    <button
                      type="button"
                      onClick={stopRecordingCleanup}
                      className="inline-flex items-center gap-1 rounded-full bg-destructive px-3 py-1 text-xs font-medium text-destructive-foreground"
                    >
                      <Square className="size-3" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startVoiceRecording()}
                      className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
                    >
                      <Mic className="size-3.5" />
                      Record
                    </button>
                  )}
                </div>
              </div>
            ) : null}

            {composerMode === "image" ? (
              <div className="space-y-2 rounded-md border border-border bg-card p-3">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setSelectedImage(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary-foreground"
                />
                <p className="text-[11px] text-muted-foreground">
                  Large photos are automatically resized (max 1600px) to save device space.
                </p>
              </div>
            ) : null}

            <textarea
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder={composerMode === "note" ? "Write your note…" : "Optional caption…"}
              required={composerMode === "note"}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  stopRecordingCleanup();
                  setComposerOpen(false);
                }}
                className="rounded-md border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMedia || recording}
                className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {savingMedia ? "Saving…" : "Save note"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(incognitoPrompt)}
        onOpenChange={(open) => {
          if (!open) setIncognitoPrompt(null);
        }}
      >
        <DialogContent className="border-border bg-elevated sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Incognito mode is on</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Incognito mode normally pauses saving activity. Do you still want to save this{" "}
            {incognitoPrompt?.kind === "highlight" ? "highlight" : "note"} on this device?
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIncognitoPrompt(null)}
              className="rounded-md border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const pending = incognitoPrompt;
                setIncognitoPrompt(null);
                if (pending) {
                  void saveAnnotation(pending, true).then((ok) => {
                    if (ok && composerOpen) {
                      setComposerOpen(false);
                      setComposerLocator(null);
                      setNoteBody("");
                    }
                  });
                }
              }}
              className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
            >
              Save anyway
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
