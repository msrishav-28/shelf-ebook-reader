import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Download, Upload, Plug, Trash2 } from "lucide-react";
import { AppBar, AppShell, Screen } from "@/components/shelf/AppShell";
import { ListRow, SectionLabel } from "@/components/shelf/pieces";
import { clearHistory, exportBackup, importBackup } from "@/db";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Shelf" },
      {
        name: "description",
        content: "Appearance, reader, library, connectors, backup and advanced settings.",
      },
      { property: "og:title", content: "Settings — Shelf" },
      { property: "og:description", content: "Configure how Shelf reads and syncs your library." },
    ],
  }),
  component: SettingsScreen,
});

function SettingsScreen() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleExport = async () => {
    setBusy(true);
    try {
      const backup = await exportBackup();
      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "shelf-backup.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(
        `Exported ${backup.works.length} work${backup.works.length === 1 ? "" : "s"} (API keys excluded).`,
      );
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not export backup.");
    } finally {
      setBusy(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const result = await importBackup(text);
      toast.success(
        `Restored ${result.works} work${result.works === 1 ? "" : "s"}, ${result.locations} reading position${result.locations === 1 ? "" : "s"}, and ${result.history} history item${result.history === 1 ? "" : "s"}.`,
      );
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not restore backup.");
    } finally {
      setBusy(false);
    }
  };

  const handleClearHistory = async () => {
    setBusy(true);
    try {
      await clearHistory();
      toast.success("Reading history cleared.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not clear history.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <AppBar
        title="Settings"
        leading={
          <Link
            to="/more"
            aria-label="Back"
            className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-5" />
          </Link>
        }
      />
      <Screen>
        <SectionLabel>Backup &amp; Restore</SectionLabel>
        <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
          <ListRow
            icon={<Download className="size-5" />}
            title="Export backup"
            subtitle="Save shelf-backup.json (library, positions, notes, history — no API keys)"
            onClick={() => {
              if (!busy) void handleExport();
            }}
          />
          <ListRow
            icon={<Upload className="size-5" />}
            title="Restore backup"
            subtitle="Import a previously exported shelf-backup.json file"
            onClick={() => {
              if (!busy) fileInputRef.current?.click();
            }}
          />
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void handleFileSelected(e)}
        />

        <SectionLabel>Servers</SectionLabel>
        <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
          <ListRow
            icon={<Plug className="size-5" />}
            title="Connectors"
            subtitle="Manage your Komga servers"
            to="/browse"
          />
        </div>

        <SectionLabel>Data</SectionLabel>
        <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
          <ListRow
            icon={<Trash2 className="size-5" />}
            title="Clear reading history"
            subtitle="Remove all recorded reading sessions from this device"
            onClick={() => {
              if (!busy) void handleClearHistory();
            }}
          />
        </div>
      </Screen>
    </AppShell>
  );
}
