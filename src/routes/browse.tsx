import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRightLeft,
  Folder,
  Server,
  Rss,
  Search,
  Plus,
  Settings2,
  Pin,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from "lucide-react";
import { AppBar, AppShell, EmptyState, IconButton, Screen } from "@/components/shelf/AppShell";
import { ListRow, SectionLabel } from "@/components/shelf/pieces";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  listKavitaSeries,
  testKavitaConnection,
  type KavitaSeries,
} from "@/connectors/kavita/client";
import {
  listKomgaSeries,
  normalizeKomgaUrl,
  testKomgaConnection,
  type KomgaSeries,
  type KomgaTestResult,
} from "@/connectors/komga/client";
import { listOpdsEntries, testOpdsConnection, type OpdsEntry } from "@/connectors/opds/client";
import {
  deleteConnector,
  ensureKavitaWork,
  ensureKomgaWork,
  ensureOpdsWork,
  getConnectorSecret,
  listConnectors,
  listLibraryItems,
  moveWorkRendition,
  saveConnector,
  type LibraryItem,
} from "@/db";
import { formatKindLabel, type Connector, type ConnectorType } from "@/domain";
import { connectors as staticConnectors, sources } from "@/lib/shelf-data";
import { openLocalPublication, openSamplePublication } from "@/lib/open-publication";

export const Route = createFileRoute("/browse")({
  head: () => ({
    meta: [
      { title: "Browse sources and connectors — Shelf" },
      {
        name: "description",
        content:
          "Browse local folders, Komga and Kavita servers, and OPDS feeds you connected yourself.",
      },
      { property: "og:title", content: "Browse — Shelf" },
      {
        property: "og:description",
        content: "Your sources, connectors and move tools in one place.",
      },
    ],
  }),
  component: BrowseScreen,
});

function kindIcon(kind: string) {
  if (kind === "server" || kind === "komga" || kind === "kavita")
    return <Server className="size-5" />;
  if (kind === "rss" || kind === "opds") return <Rss className="size-5" />;
  return <Folder className="size-5" />;
}

function BrowseScreen() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("sources");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);

  const [savedConnectors, setSavedConnectors] = useState<Connector[]>([]);
  const [activeConnector, setActiveConnector] = useState<Connector | null>(null);
  const [komgaSeries, setKomgaSeries] = useState<KomgaSeries[]>([]);
  const [kavitaSeries, setKavitaSeries] = useState<KavitaSeries[]>([]);
  const [opdsEntries, setOpdsEntries] = useState<OpdsEntry[]>([]);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);

  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [moveTarget, setMoveTarget] = useState<LibraryItem | null>(null);
  const [moveConnectorId, setMoveConnectorId] = useState("");
  const [moveSeriesId, setMoveSeriesId] = useState("");
  const [moveTitle, setMoveTitle] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ConnectorType>("komga");
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [label, setLabel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<KomgaTestResult | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [rows, works] = await Promise.all([listConnectors(), listLibraryItems()]);
      setSavedConnectors(rows);
      setLibraryItems(works);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not load connectors.");
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const match = (t: string) => (query ? t.toLowerCase().includes(query.toLowerCase()) : true);

  const goToReader = (workId: string) => {
    void navigate({ to: "/reader/$workId", params: { workId } });
  };

  const openConnectorBrowser = async (connector: Connector) => {
    setActiveConnector(connector);
    setLoadingSeries(true);
    setSeriesError(null);
    setKomgaSeries([]);
    setKavitaSeries([]);
    setOpdsEntries([]);

    try {
      const key = await getConnectorSecret(connector.secretId);
      if (connector.type === "komga") {
        setKomgaSeries(await listKomgaSeries(connector.baseUrl, key));
      } else if (connector.type === "kavita") {
        if (!key) throw new Error("API key is missing for this Kavita server.");
        setKavitaSeries(await listKavitaSeries(connector.baseUrl, key));
      } else {
        setOpdsEntries(await listOpdsEntries(connector.baseUrl));
      }
    } catch (cause) {
      setSeriesError(
        cause instanceof Error ? cause.message : "Could not load items from this server.",
      );
    } finally {
      setLoadingSeries(false);
    }
  };

  const openAddConnector = (type: ConnectorType) => {
    setModalType(type);
    setEditingId(undefined);
    setLabel(type === "komga" ? "My Komga" : type === "kavita" ? "My Kavita" : "My OPDS");
    setBaseUrl(
      type === "komga"
        ? "http://localhost:25600"
        : type === "kavita"
          ? "http://localhost:5000"
          : "https://example.org/opds",
    );
    setApiKey("");
    setTestResult(null);
    setModalOpen(true);
  };

  const openEditConnector = async (connector: Connector) => {
    setModalType(connector.type);
    setEditingId(connector.id);
    setLabel(connector.label);
    setBaseUrl(connector.baseUrl);
    const existingKey = await getConnectorSecret(connector.secretId);
    setApiKey(existingKey ?? "");
    setTestResult(null);
    setModalOpen(true);
  };

  const onSource = (id: string) => {
    if (id === "local-files") void openLocalPublication(goToReader);
    else if (id === "sample-pdf") void openSamplePublication("sample.pdf", goToReader);
    else if (id === "sample-epub") void openSamplePublication("sample.epub", goToReader);
    else if (id === "sample-cbz") void openSamplePublication("sample.cbz", goToReader);
    else if (id === "komga" || id === "kavita" || id === "opds") {
      setTab("connectors");
      const first = savedConnectors.find((c) => c.type === id);
      if (first) {
        void openConnectorBrowser(first);
      } else {
        openAddConnector(id);
      }
    } else {
      toast.message("This source is not available yet.");
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result =
        modalType === "komga"
          ? await testKomgaConnection(baseUrl, apiKey)
          : modalType === "kavita"
            ? await testKavitaConnection(baseUrl, apiKey)
            : await testOpdsConnection(baseUrl);
      setTestResult(result);
    } finally {
      setTesting(false);
    }
  };

  const handleSaveConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const normalized = normalizeKomgaUrl(baseUrl);
      await saveConnector({
        ...(editingId ? { id: editingId } : {}),
        type: modalType,
        label,
        baseUrl: normalized,
        apiKey,
      });
      await loadData();
      setModalOpen(false);
      toast.success("Server saved.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not save server.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConnector = async () => {
    if (!editingId) return;
    try {
      await deleteConnector(editingId);
      if (activeConnector?.id === editingId) {
        setActiveConnector(null);
      }
      await loadData();
      setModalOpen(false);
      toast.success("Server removed.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not remove server.");
    }
  };

  const handleOpenKomgaSeries = async (series: KomgaSeries) => {
    if (!activeConnector) return;
    const { workId } = await ensureKomgaWork({
      connectorId: activeConnector.id,
      seriesId: series.id,
      title: series.metadata?.title || series.name,
    });
    void navigate({ to: "/series/$workId", params: { workId } });
  };

  const handleOpenKavitaSeries = async (series: KavitaSeries) => {
    if (!activeConnector) return;
    const { workId } = await ensureKavitaWork({
      connectorId: activeConnector.id,
      seriesId: series.id,
      title: series.name,
    });
    void navigate({ to: "/series/$workId", params: { workId } });
  };

  const handleOpenOpdsEntry = async (entry: OpdsEntry) => {
    if (!activeConnector) return;
    const { workId } = await ensureOpdsWork({
      connectorId: activeConnector.id,
      entryId: entry.id,
      title: entry.title,
      href: entry.href,
      mime: entry.mime,
      ...(entry.author ? { authors: [entry.author] } : {}),
    });
    void navigate({ to: "/series/$workId", params: { workId } });
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget) return;
    const connector = savedConnectors.find((c) => c.id === moveConnectorId);
    if (!connector) {
      toast.error("Select a destination server.");
      return;
    }
    try {
      if (connector.type === "komga") {
        await moveWorkRendition({
          workId: moveTarget.work.id,
          kind: "komga_series",
          source: {
            connectorId: connector.id,
            seriesId: moveSeriesId.trim(),
            title: moveTitle.trim() || moveTarget.work.title,
          },
        });
      } else if (connector.type === "kavita") {
        const numericId = Number(moveSeriesId.trim());
        if (!Number.isInteger(numericId) || numericId <= 0) {
          toast.error("Enter a numeric Kavita series ID.");
          return;
        }
        await moveWorkRendition({
          workId: moveTarget.work.id,
          kind: "kavita_series",
          source: {
            connectorId: connector.id,
            seriesId: numericId,
            title: moveTitle.trim() || moveTarget.work.title,
          },
        });
      } else {
        toast.message("Select a Komga or Kavita server to migrate this title.");
        return;
      }
      toast.success(`Moved "${moveTarget.work.title}" while keeping your progress and notes.`);
      setMoveTarget(null);
      await loadData();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not move work.");
    }
  };

  const currentOrigin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";

  return (
    <AppShell>
      <AppBar
        title={activeConnector ? activeConnector.label : "Browse"}
        leading={
          activeConnector ? (
            <IconButton label="Back to connectors" onClick={() => setActiveConnector(null)}>
              <ArrowLeft className="size-5" />
            </IconButton>
          ) : undefined
        }
        actions={
          <IconButton label="Search sources" onClick={() => setSearching((s) => !s)}>
            <Search className="size-5" />
          </IconButton>
        }
      />
      <Screen>
        {searching ? (
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={activeConnector ? "Filter titles" : "Filter rows"}
            className="mb-3 w-full rounded-md border border-border bg-muted px-3 py-2 text-sm placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          />
        ) : null}

        {activeConnector ? (
          <div>
            {loadingSeries ? (
              <p className="text-sm text-muted-foreground">Loading from {activeConnector.label}…</p>
            ) : seriesError ? (
              <div className="space-y-3 rounded-md border border-destructive/40 bg-card p-4 text-sm">
                <p className="text-destructive">{seriesError}</p>
                <button
                  type="button"
                  onClick={() => void openEditConnector(activeConnector)}
                  className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                >
                  Check connection settings
                </button>
              </div>
            ) : activeConnector.type === "komga" ? (
              komgaSeries.filter((s) => match(s.metadata?.title || s.name)).length === 0 ? (
                <EmptyState face="（；¬＿¬）" caption="No series found on this Komga server" />
              ) : (
                <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                  {komgaSeries
                    .filter((s) => match(s.metadata?.title || s.name))
                    .map((s) => (
                      <ListRow
                        key={s.id}
                        icon={<Server className="size-5" />}
                        title={s.metadata?.title || s.name}
                        subtitle={`${s.booksCount} chapter${s.booksCount === 1 ? "" : "s"}`}
                        onClick={() => void handleOpenKomgaSeries(s)}
                      />
                    ))}
                </div>
              )
            ) : activeConnector.type === "kavita" ? (
              kavitaSeries.filter((s) => match(s.name)).length === 0 ? (
                <EmptyState face="（；¬＿¬）" caption="No series found on this Kavita server" />
              ) : (
                <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                  {kavitaSeries
                    .filter((s) => match(s.name))
                    .map((s) => (
                      <ListRow
                        key={s.id}
                        icon={<Server className="size-5" />}
                        title={s.name}
                        subtitle={s.pages ? `${s.pages} pages` : undefined}
                        onClick={() => void handleOpenKavitaSeries(s)}
                      />
                    ))}
                </div>
              )
            ) : opdsEntries.filter((e) => match(e.title)).length === 0 ? (
              <EmptyState face="（；¬＿¬）" caption="No readable entries found in this OPDS feed" />
            ) : (
              <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                {opdsEntries
                  .filter((e) => match(e.title))
                  .map((entry) => (
                    <ListRow
                      key={entry.id}
                      icon={<Rss className="size-5" />}
                      title={entry.title}
                      subtitle={entry.author || entry.mime}
                      onClick={() => void handleOpenOpdsEntry(entry)}
                    />
                  ))}
              </div>
            )}
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="grid w-full max-w-md grid-cols-3 bg-transparent p-0">
              {[
                { id: "sources", label: "Sources" },
                { id: "connectors", label: "Connectors" },
                { id: "move", label: "Move" },
              ].map((t) => (
                <TabsTrigger
                  key={t.id}
                  value={t.id}
                  className="rounded-none border-b-2 border-transparent bg-transparent pb-2 text-sm text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
                >
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="sources">
              <SectionLabel>Last used</SectionLabel>
              <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                {sources.lastUsed
                  .filter((r) => match(r.title))
                  .map((r) => (
                    <ListRow
                      key={`last-${r.id}`}
                      icon={kindIcon(r.kind)}
                      title={r.title}
                      subtitle={r.subtitle}
                      trailing={<TrailingSource />}
                      onClick={() => onSource(r.id)}
                    />
                  ))}
              </div>

              {sources.groups.map((g) => {
                const rows = g.rows.filter((r) => match(r.title));
                if (rows.length === 0) return null;
                return (
                  <div key={g.label}>
                    <SectionLabel>{g.label}</SectionLabel>
                    <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                      {rows.map((r) => {
                        const count = savedConnectors.filter((c) => c.type === r.id).length;
                        return (
                          <ListRow
                            key={r.id}
                            icon={kindIcon(r.kind)}
                            title={r.title}
                            subtitle={
                              count > 0
                                ? `${count} server${count === 1 ? "" : "s"} configured`
                                : r.subtitle
                            }
                            trailing={<TrailingSource />}
                            onClick={() => onSource(r.id)}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </TabsContent>

            <TabsContent value="connectors">
              <SectionLabel>Connected</SectionLabel>
              {savedConnectors.length === 0 ? (
                <p className="px-3 py-3 text-sm text-muted-foreground sm:px-4">
                  None connected yet
                </p>
              ) : (
                <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                  {savedConnectors
                    .filter((c) => match(c.label) || match(c.baseUrl))
                    .map((c) => (
                      <div key={c.id} className="flex items-center">
                        <div className="min-w-0 flex-1">
                          <ListRow
                            icon={kindIcon(c.type)}
                            title={c.label}
                            subtitle={`${c.type.toUpperCase()} · ${c.baseUrl}`}
                            onClick={() => void openConnectorBrowser(c)}
                          />
                        </div>
                        <button
                          type="button"
                          aria-label={`Configure ${c.label}`}
                          onClick={() => void openEditConnector(c)}
                          className="mr-2 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Settings2 className="size-4" />
                        </button>
                      </div>
                    ))}
                </div>
              )}

              <SectionLabel>Available</SectionLabel>
              <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                {staticConnectors.available
                  .filter((c) => match(c.title))
                  .map((c) => (
                    <ListRow
                      key={c.id}
                      icon={<Plus className="size-5" />}
                      title={c.title}
                      trailing={<Plus className="size-5" />}
                      onClick={() => {
                        if (c.id === "add-komga") openAddConnector("komga");
                        else if (c.id === "add-kavita") openAddConnector("kavita");
                        else if (c.id === "add-opds") openAddConnector("opds");
                        else void openLocalPublication(goToReader);
                      }}
                    />
                  ))}
              </div>
            </TabsContent>

            <TabsContent value="move">
              {libraryItems.length === 0 ? (
                <EmptyState face="（；¬＿¬）" caption="Nothing to move" />
              ) : (
                <div>
                  <SectionLabel>
                    Re-link a work to another server (keeps progress &amp; notes)
                  </SectionLabel>
                  <div className="hairline-y overflow-hidden rounded-md border border-border bg-card">
                    {libraryItems
                      .filter((item) => match(item.work.title))
                      .map((item) => (
                        <ListRow
                          key={item.work.id}
                          icon={<ArrowRightLeft className="size-5" />}
                          title={item.work.title}
                          subtitle={
                            item.rendition ? formatKindLabel(item.rendition.kind) : "Unknown"
                          }
                          onClick={() => {
                            setMoveTarget(item);
                            setMoveConnectorId(savedConnectors[0]?.id ?? "");
                            setMoveSeriesId("");
                            setMoveTitle(item.work.title);
                          }}
                        />
                      ))}
                  </div>
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </Screen>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="border-border bg-elevated sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingId
                ? `Configure ${modalType.toUpperCase()}`
                : `Add ${modalType.toUpperCase()}`}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveConnector(e)} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs text-muted-foreground" htmlFor="conn-label">
                Name
              </label>
              <input
                id="conn-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-muted-foreground" htmlFor="conn-url">
                {modalType === "opds" ? "Feed URL" : "Server URL"}
              </label>
              <input
                id="conn-url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                required
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
              />
            </div>

            {modalType !== "opds" ? (
              <div>
                <label className="mb-1 block text-xs text-muted-foreground" htmlFor="conn-key">
                  API key (stored only on this device)
                </label>
                <input
                  id="conn-key"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={`Paste your ${modalType.toUpperCase()} API key`}
                  className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
                />
              </div>
            ) : null}

            {testResult ? (
              <div
                className={`rounded-md border p-3 text-xs ${
                  testResult.ok
                    ? "border-primary/40 bg-primary/10 text-foreground"
                    : "border-destructive/40 bg-destructive/10 text-foreground"
                }`}
              >
                <div className="flex items-start gap-2">
                  {testResult.ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  ) : (
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  )}
                  <div className="space-y-2">
                    <p>
                      {testResult.ok
                        ? modalType === "opds"
                          ? `Connected! Found ${testResult.libraryCount} readable entries.`
                          : `Connected! Found ${testResult.libraryCount} librar${testResult.libraryCount === 1 ? "y" : "ies"}.`
                        : testResult.message}
                    </p>
                    {!testResult.ok &&
                    modalType === "komga" &&
                    testResult.kind === "cors_or_network" ? (
                      <div className="rounded bg-background/80 p-2 font-mono text-[11px] text-muted-foreground">
                        <p className="mb-1 font-sans text-foreground">
                          Add this to your Komga <code>application.yml</code>:
                        </p>
                        <pre className="overflow-x-auto">{`komga:\n  cors:\n    allowed-origins:\n      - ${currentOrigin}`}</pre>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTestConnection()}
                  className="rounded-md border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  {testing ? "Testing…" : "Test connection"}
                </button>
                {editingId ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteConnector()}
                    aria-label="Delete server"
                    className="grid size-9 place-items-center rounded-md border border-border text-destructive hover:bg-muted"
                  >
                    <Trash2 className="size-4" />
                  </button>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(moveTarget)}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
      >
        <DialogContent className="border-border bg-elevated sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Move &ldquo;{moveTarget?.work.title}&rdquo;</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => void handleMoveSubmit(e)} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs text-muted-foreground" htmlFor="move-server">
                Destination server
              </label>
              <select
                id="move-server"
                value={moveConnectorId}
                onChange={(e) => setMoveConnectorId(e.target.value)}
                required
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground"
              >
                <option value="">Select a server…</option>
                {savedConnectors
                  .filter((c) => c.type === "komga" || c.type === "kavita")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({c.type.toUpperCase()})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground" htmlFor="move-series-id">
                Destination series ID
              </label>
              <input
                id="move-series-id"
                value={moveSeriesId}
                onChange={(e) => setMoveSeriesId(e.target.value)}
                placeholder="Series ID on target server"
                required
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="rounded-md border border-border px-3 py-2 text-xs text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
              >
                Move work
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function TrailingSource() {
  return (
    <>
      <span className="hidden items-center gap-1 text-xs text-primary sm:inline-flex">
        <Sparkles className="size-4" /> Latest
      </span>
      <Pin className="size-4" />
    </>
  );
}
