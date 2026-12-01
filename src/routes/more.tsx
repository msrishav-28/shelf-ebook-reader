import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Download,
  EyeOff,
  ListOrdered,
  Layers,
  BarChart3,
  Database,
  Settings,
  Info,
  HelpCircle,
  Library,
  Users,
} from "lucide-react";
import { AppBar, AppShell, Screen } from "@/components/shelf/AppShell";
import { ListRow } from "@/components/shelf/pieces";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getSettings, updateSettings } from "@/db";

export const Route = createFileRoute("/more")({
  head: () => ({
    meta: [
      { title: "More settings and tools — Shelf" },
      {
        name: "description",
        content: "Downloaded-only mode, incognito reading, categories, storage and app settings.",
      },
      { property: "og:title", content: "More — Shelf" },
      {
        property: "og:description",
        content: "Toggles, storage, categories and settings for Shelf.",
      },
    ],
  }),
  component: MoreScreen,
});

function MoreScreen() {
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [incognito, setIncognito] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getSettings().then((settings) => {
      if (cancelled) return;
      setDownloadedOnly(settings.downloadedOnly);
      setIncognito(settings.incognito);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleDownloadedOnly = async (checked: boolean) => {
    setDownloadedOnly(checked);
    try {
      await updateSettings({ downloadedOnly: checked });
      toast.message(
        checked ? "Showing downloaded local files only." : "Showing all library works.",
      );
    } catch (cause) {
      setDownloadedOnly(!checked);
      toast.error(cause instanceof Error ? cause.message : "Could not save setting.");
    }
  };

  const toggleIncognito = async (checked: boolean) => {
    setIncognito(checked);
    try {
      await updateSettings({ incognito: checked });
      toast.message(checked ? "Incognito mode on. Reading history paused." : "Incognito mode off.");
    } catch (cause) {
      setIncognito(!checked);
      toast.error(cause instanceof Error ? cause.message : "Could not save setting.");
    }
  };

  const comingSoon = (label: string) => {
    toast.message(`${label} will be available in a future phase.`);
  };

  return (
    <AppShell>
      <AppBar title="More" />
      <Screen>
        <div className="mb-6 flex flex-col items-center gap-2 py-6 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground">
            <Library className="size-7" />
          </span>
          <p className="text-xl font-semibold tracking-tight">Shelf</p>
        </div>

        <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
          <ToggleRow
            icon={<Download className="size-5" />}
            title="Downloaded only"
            subtitle="Filters all entries in your library"
            checked={downloadedOnly}
            onChange={(v) => void toggleDownloadedOnly(v)}
          />
          <ToggleRow
            icon={<EyeOff className="size-5" />}
            title="Incognito mode"
            subtitle="Pauses reading history"
            checked={incognito}
            onChange={(v) => void toggleIncognito(v)}
          />
        </div>

        <Group>
          <ListRow
            icon={<ListOrdered className="size-5" />}
            title="Download queue"
            onClick={() => comingSoon("Download queue")}
          />
          <ListRow
            icon={<Layers className="size-5" />}
            title="Categories"
            onClick={() => comingSoon("Categories")}
          />
          <ListRow
            icon={<BarChart3 className="size-5" />}
            title="Statistics"
            onClick={() => comingSoon("Statistics")}
          />
          <ListRow icon={<Database className="size-5" />} title="Data and storage" to="/settings" />
        </Group>

        <Group>
          <ListRow icon={<Users className="size-5" />} title="Circle" to="/circle" />
          <ListRow icon={<Settings className="size-5" />} title="Settings" to="/settings" />
        </Group>

        <Group>
          <ListRow
            icon={<Info className="size-5" />}
            title="About"
            onClick={() => setAboutOpen(true)}
          />
          <ListRow
            icon={<HelpCircle className="size-5" />}
            title="Help"
            onClick={() => setHelpOpen(true)}
          />
        </Group>
      </Screen>

      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent className="border-border bg-elevated sm:max-w-md">
          <DialogHeader>
            <DialogTitle>About Shelf</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p className="text-foreground">
              Shelf is a private reader for your own comics, ebooks, and PDFs.
            </p>
            <blockquote className="rounded-md border border-border bg-card p-3 text-xs leading-relaxed text-foreground">
              Shelf is a reader for files and servers you configure. We do not host publications.
              You are responsible for the copies you add.
            </blockquote>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="border-border bg-elevated sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Help</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              <strong className="text-foreground">Local files:</strong> Open Library or Browse and
              choose any PDF, EPUB, or CBZ file on your device.
            </p>
            <p>
              <strong className="text-foreground">Komga servers:</strong> Go to Browse → Connectors
              to add your Komga URL and API key. Your Komga server must allow this site&apos;s
              origin in its CORS settings.
            </p>
            <p>
              <strong className="text-foreground">Backups:</strong> Go to Settings → Backup to
              export or restore your library and reading positions. Server API keys are never
              included in default backups.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return (
    <div className="hairline-y mt-4 overflow-hidden rounded-md border border-border bg-card">
      {children}
    </div>
  );
}

function ToggleRow({
  icon,
  title,
  subtitle,
  checked,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 sm:px-4">
      <span className="shrink-0 text-primary">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
