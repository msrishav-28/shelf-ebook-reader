import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppBar, AppShell, EmptyState, IconButton, Screen } from "@/components/shelf/AppShell";
import { Cover, DayHeader } from "@/components/shelf/pieces";
import { clearHistory, deleteHistoryEvent, listHistoryItems, type HistoryItem } from "@/db";
import { formatKindLabel, type Locator } from "@/domain";

export const Route = createFileRoute("/history")({
  head: () => ({
    meta: [
      { title: "History — Shelf" },
      {
        name: "description",
        content: "Everything you read recently, with the exact spot you left off.",
      },
      { property: "og:title", content: "History — Shelf" },
      { property: "og:description", content: "Resume any chapter from your reading history." },
    ],
  }),
  component: HistoryScreen,
});

function dayBucket(iso: string): "Today" | "Yesterday" | "Earlier" {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const ts = date.getTime();
  if (ts >= startOfToday) return "Today";
  if (ts >= startOfYesterday) return "Yesterday";
  return "Earlier";
}

function formatLocator(locator: Locator): string {
  if (locator.type === "pdf_page" || locator.type === "image_page") {
    return `Page ${locator.page}`;
  }
  return "In progress";
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function HistoryScreen() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await listHistoryItems();
      setItems(rows);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not load reading history.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const groups: Record<"Today" | "Yesterday" | "Earlier", HistoryItem[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const item of items) {
      groups[dayBucket(item.event.at)].push(item);
    }
    return (["Today", "Yesterday", "Earlier"] as const)
      .map((label) => ({ label, rows: groups[label] }))
      .filter((g) => g.rows.length > 0);
  }, [items]);

  const handleDelete = async (id: string) => {
    try {
      await deleteHistoryEvent(id);
      setItems((prev) => prev.filter((item) => item.event.id !== id));
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not remove history entry.");
    }
  };

  const handleClear = async () => {
    try {
      await clearHistory();
      setItems([]);
      toast.success("Reading history cleared.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not clear reading history.");
    }
  };

  return (
    <AppShell>
      <AppBar
        title="History"
        actions={
          items.length > 0 ? (
            <IconButton label="Clear history" onClick={() => void handleClear()}>
              <Trash2 className="size-5" />
            </IconButton>
          ) : undefined
        }
      />
      <Screen>
        {!ready ? (
          <p className="text-sm text-muted-foreground">Loading history…</p>
        ) : grouped.length === 0 ? (
          <EmptyState face="（；¬＿¬）" caption="Nothing read yet" />
        ) : (
          <div className="space-y-2">
            {grouped.map((group) => (
              <section key={group.label}>
                <DayHeader>{group.label}</DayHeader>
                <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
                  {group.rows.map(({ event, work, rendition }) => (
                    <li key={event.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                      <Link
                        to="/series/$workId"
                        params={{ workId: work.id }}
                        className="h-14 w-10 shrink-0 overflow-hidden rounded-sm"
                      >
                        <Cover title={work.title} />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/series/$workId"
                          params={{ workId: work.id }}
                          className="block truncate text-sm font-medium text-foreground hover:underline"
                        >
                          {work.title}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {rendition ? `${formatKindLabel(rendition.kind)} · ` : ""}
                          {formatLocator(event.locator)} · {formatTime(event.at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Link
                          to="/reader/$workId"
                          params={{ workId: work.id }}
                          aria-label={`Resume ${work.title}`}
                          className="grid size-9 place-items-center rounded-full text-primary hover:bg-muted"
                        >
                          <Play className="size-4" />
                        </Link>
                        <button
                          type="button"
                          aria-label={`Remove ${work.title} from history`}
                          onClick={() => void handleDelete(event.id)}
                          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Screen>
    </AppShell>
  );
}
