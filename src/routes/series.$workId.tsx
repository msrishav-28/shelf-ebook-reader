import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Play, Share2 } from "lucide-react";
import { toast } from "sonner";
import { AppBar, AppShell, Screen } from "@/components/shelf/AppShell";
import { Cover, ListRow, SectionLabel } from "@/components/shelf/pieces";
import { listKavitaChapters, type KavitaChapter } from "@/connectors/kavita/client";
import { listKomgaBooks, type KomgaBook } from "@/connectors/komga/client";
import {
  getCircleSession,
  getConnector,
  getConnectorSecret,
  getLocation,
  getPrimaryRendition,
  getWork,
  type CircleSession,
} from "@/db";
import {
  formatKindLabel,
  isKavitaSource,
  isKomgaSource,
  isOpdsSource,
  type Rendition,
  type Work,
} from "@/domain";
import {
  fetchCircleMe,
  pushWorkMetadata,
  shareWorkWithMember,
  unshareWorkFromMember,
} from "@/sync/client";
import type { CircleMember } from "@/sync/types";

export const Route = createFileRoute("/series/$workId")({
  head: () => ({
    meta: [
      { title: "Series details — Shelf" },
      {
        name: "description",
        content: "Cover, author, chapter list and where you left off for this work.",
      },
      { property: "og:title", content: "Series details — Shelf" },
      { property: "og:description", content: "Resume or start reading, and browse every chapter." },
    ],
  }),
  component: SeriesScreen,
});

function SeriesScreen() {
  const { workId } = Route.useParams();
  const [work, setWork] = useState<Work | null>(null);
  const [rendition, setRendition] = useState<Rendition | null>(null);
  const [started, setStarted] = useState(false);
  const [missing, setMissing] = useState(false);
  const [komgaBooks, setKomgaBooks] = useState<KomgaBook[]>([]);
  const [kavitaChapters, setKavitaChapters] = useState<KavitaChapter[]>([]);
  const [komgaError, setKomgaError] = useState<string | null>(null);
  const [circleSession, setCircleSession] = useState<CircleSession | null>(null);
  const [circleMembers, setCircleMembers] = useState<CircleMember[]>([]);
  const [sharingBusy, setSharingBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [nextWork, nextRendition, nextCircle] = await Promise.all([
        getWork(workId),
        getPrimaryRendition(workId),
        getCircleSession(),
      ]);
      if (cancelled) return;
      if (!nextWork || !nextRendition) {
        setMissing(true);
        return;
      }
      const location = await getLocation(nextRendition.id);
      if (cancelled) return;
      setWork(nextWork);
      setRendition(nextRendition);
      setStarted(Boolean(location));
      setCircleSession(nextCircle);

      if (nextCircle && nextCircle.role === "owner") {
        void fetchCircleMe(nextCircle.serverUrl, nextCircle.token)
          .then((me) => {
            if (!cancelled) {
              setCircleMembers(me.members.filter((m) => m.id !== nextCircle.user.id));
            }
          })
          .catch(() => {
            // Sync server offline; sharing controls stay hidden
          });
      }

      if (nextRendition.kind === "komga_series" && isKomgaSource(nextRendition.source)) {
        try {
          const connector = await getConnector(nextRendition.source.connectorId);
          if (!connector) {
            setKomgaError("The Komga server for this series was removed.");
            return;
          }
          const key = await getConnectorSecret(connector.secretId);
          const books = await listKomgaBooks(connector.baseUrl, key, nextRendition.source.seriesId);
          if (!cancelled) {
            setKomgaBooks(books);
          }
        } catch (cause) {
          if (!cancelled) {
            setKomgaError(
              cause instanceof Error ? cause.message : "Could not load chapters from Komga.",
            );
          }
        }
      } else if (nextRendition.kind === "kavita_series" && isKavitaSource(nextRendition.source)) {
        try {
          const connector = await getConnector(nextRendition.source.connectorId);
          const key = connector ? await getConnectorSecret(connector.secretId) : undefined;
          if (!connector || !key) {
            setKomgaError("The Kavita server or API key for this series is missing.");
            return;
          }
          const chapters = await listKavitaChapters(
            connector.baseUrl,
            key,
            nextRendition.source.seriesId,
          );
          if (!cancelled) {
            setKavitaChapters(chapters);
          }
        } catch (cause) {
          if (!cancelled) {
            setKomgaError(
              cause instanceof Error ? cause.message : "Could not load chapters from Kavita.",
            );
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workId]);

  if (missing) {
    return (
      <AppShell>
        <AppBar
          title="Not found"
          leading={
            <Link
              to="/"
              aria-label="Back"
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <ArrowLeft className="size-5" />
            </Link>
          }
        />
        <Screen>
          <p className="text-sm text-muted-foreground">This work is not in your library.</p>
        </Screen>
      </AppShell>
    );
  }

  if (!work || !rendition) {
    return (
      <AppShell>
        <AppBar title="Series" />
        <Screen>
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Screen>
      </AppShell>
    );
  }

  const subtitle = isKomgaSource(rendition.source)
    ? `${formatKindLabel(rendition.kind)} · ${rendition.source.title}`
    : isKavitaSource(rendition.source)
      ? `${formatKindLabel(rendition.kind)} · ${rendition.source.title}`
      : isOpdsSource(rendition.source)
        ? `${formatKindLabel(rendition.kind)} · ${rendition.source.title}`
        : `${formatKindLabel(rendition.kind)} · ${rendition.source.fileName}`;

  return (
    <AppShell>
      <AppBar
        title={work.title}
        leading={
          <Link
            to="/"
            aria-label="Back"
            className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-5" />
          </Link>
        }
      />
      <Screen>
        <div className="flex gap-4 sm:gap-6">
          <div className="h-40 w-28 shrink-0 sm:h-56 sm:w-38">
            <Cover title={work.title} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold sm:text-2xl">{work.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
            <Link
              to="/reader/$workId"
              params={{ workId: work.id }}
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Play className="size-4" />
              {started ? "Resume" : "Start"}
            </Link>
          </div>
        </div>

        {circleSession?.role === "owner" && circleMembers.length > 0 ? (
          <div className="mt-6">
            <SectionLabel>Share with Circle</SectionLabel>
            <div className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
              {circleMembers.map((member) => (
                <div key={member.id} className="flex items-center justify-between px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Share2 className="size-4 text-primary" />
                    <div>
                      <p className="text-sm text-foreground">{member.displayName}</p>
                      <p className="text-xs text-muted-foreground capitalize">{member.role}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sharingBusy}
                      onClick={() => {
                        setSharingBusy(true);
                        void (async () => {
                          try {
                            await pushWorkMetadata(circleSession.serverUrl, circleSession.token, {
                              id: work.id,
                              title: work.title,
                              sortTitle: work.sortTitle,
                              authors: work.authors,
                              tags: work.tags,
                              renditionId: rendition.id,
                              renditionKind: rendition.kind,
                              renditionLabel: subtitle,
                            });
                            await shareWorkWithMember(
                              circleSession.serverUrl,
                              circleSession.token,
                              work.id,
                              member.id,
                              member.role === "viewer" ? "viewer" : "member",
                            );
                            toast.success(`Shared "${work.title}" with ${member.displayName}.`);
                          } catch (cause) {
                            toast.error(
                              cause instanceof Error ? cause.message : "Could not share work.",
                            );
                          } finally {
                            setSharingBusy(false);
                          }
                        })();
                      }}
                      className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
                    >
                      Share
                    </button>
                    <button
                      type="button"
                      disabled={sharingBusy}
                      onClick={() => {
                        setSharingBusy(true);
                        void (async () => {
                          try {
                            await unshareWorkFromMember(
                              circleSession.serverUrl,
                              circleSession.token,
                              work.id,
                              member.id,
                            );
                            toast.message(`Unshared with ${member.displayName}.`);
                          } catch (cause) {
                            toast.error(
                              cause instanceof Error ? cause.message : "Could not revoke share.",
                            );
                          } finally {
                            setSharingBusy(false);
                          }
                        })();
                      }}
                      className="rounded-md border border-border px-3 py-1.5 text-xs text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {rendition.kind === "komga_series" || rendition.kind === "kavita_series" ? (
          <div className="mt-6">
            <SectionLabel>Chapters</SectionLabel>
            {komgaError ? (
              <p className="px-3 text-sm text-destructive sm:px-4">{komgaError}</p>
            ) : rendition.kind === "komga_series" ? (
              komgaBooks.length === 0 ? (
                <p className="px-3 text-sm text-muted-foreground sm:px-4">Loading chapters…</p>
              ) : (
                <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                  {komgaBooks.map((book) => (
                    <ListRow
                      key={book.id}
                      title={book.name}
                      subtitle={
                        book.media?.pagesCount ? `${book.media.pagesCount} pages` : undefined
                      }
                      to="/reader/$workId"
                      params={{ workId: work.id }}
                      search={{ chapterId: book.id }}
                    />
                  ))}
                </div>
              )
            ) : kavitaChapters.length === 0 ? (
              <p className="px-3 text-sm text-muted-foreground sm:px-4">Loading chapters…</p>
            ) : (
              <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                {kavitaChapters.map((ch) => (
                  <ListRow
                    key={ch.id}
                    title={ch.title || `Chapter ${ch.number ?? ch.id}`}
                    subtitle={`${ch.pages} pages`}
                    to="/reader/$workId"
                    params={{ workId: work.id }}
                    search={{ chapterId: String(ch.id) }}
                  />
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Screen>
    </AppShell>
  );
}
