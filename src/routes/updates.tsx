import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, RefreshCw } from "lucide-react";
import { AppBar, AppShell, EmptyState, IconButton, Screen } from "@/components/shelf/AppShell";
import { Cover, DayHeader } from "@/components/shelf/pieces";
import { listLibraryItems, type LibraryItem } from "@/db";
import { formatKindLabel } from "@/domain";

export const Route = createFileRoute("/updates")({
  head: () => ({
    meta: [
      { title: "Updates — Shelf" },
      {
        name: "description",
        content: "New chapters from your connected Komga, Kavita and OPDS libraries.",
      },
      { property: "og:title", content: "Updates — Shelf" },
      { property: "og:description", content: "New chapters from your own servers and feeds." },
    ],
  }),
  component: UpdatesScreen,
});

function UpdatesScreen() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    const rows = await listLibraryItems();
    const recent = rows
      .slice()
      .sort((a, b) => b.work.updatedAt.localeCompare(a.work.updatedAt))
      .slice(0, 20);
    setItems(recent);
    setReady(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AppShell>
      <AppBar
        title="Updates"
        actions={
          <>
            <Link
              to="/upcoming"
              aria-label="Upcoming"
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <CalendarDays className="size-5" />
            </Link>
            <IconButton label="Refresh" onClick={() => void load()}>
              <RefreshCw className="size-5" />
            </IconButton>
          </>
        }
      />
      <Screen>
        {!ready ? (
          <p className="text-sm text-muted-foreground">Checking for updates…</p>
        ) : items.length === 0 ? (
          <EmptyState face="（・Д・。）" caption="No recent updates" />
        ) : (
          <ul>
            {items.map((item) => (
              <li key={item.work.id}>
                <DayHeader>{new Date(item.work.updatedAt).toLocaleDateString()}</DayHeader>
                <Link
                  to="/series/$workId"
                  params={{ workId: item.work.id }}
                  className="flex items-center gap-3 rounded-md px-3 py-2 transition-colors hover:bg-muted/60"
                >
                  <div className="h-16 w-11 shrink-0">
                    <Cover title={item.work.title} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{item.work.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.rendition ? formatKindLabel(item.rendition.kind) : "Work"} · Updated{" "}
                      {new Date(item.work.updatedAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Screen>
    </AppShell>
  );
}
