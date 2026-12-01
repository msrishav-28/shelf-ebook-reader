import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Copy, LogOut, UserPlus, UserX, Users } from "lucide-react";
import { AppBar, AppShell, Screen } from "@/components/shelf/AppShell";
import { SectionLabel } from "@/components/shelf/pieces";
import { clearCircleSession, getCircleSession, saveCircleSession, type CircleSession } from "@/db";
import {
  acceptCircleInvite,
  bootstrapCircle,
  createCircleInvite,
  fetchCircleMe,
  kickCircleMember,
} from "@/sync/client";
import type { CircleMember } from "@/sync/types";

export const Route = createFileRoute("/circle")({
  validateSearch: (search: Record<string, unknown>): { invite?: string } => {
    return typeof search["invite"] === "string" ? { invite: search["invite"] } : {};
  },
  head: () => ({
    meta: [
      { title: "Circle — Shelf" },
      {
        name: "description",
        content: "Manage your private reading circle, invite links, and member permissions.",
      },
    ],
  }),
  component: CircleScreen,
});

function parseInviteInput(raw: string): { code: string; serverUrl?: string } {
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    const code = url.searchParams.get("invite") ?? "";
    if (code) {
      return { code, serverUrl: url.origin };
    }
  } catch {
    // Plain invite code
  }
  return { code: trimmed };
}

function CircleScreen() {
  const { invite } = Route.useSearch();
  const [session, setSession] = useState<CircleSession | null>(null);
  const [members, setMembers] = useState<CircleMember[]>([]);
  const [loading, setLoading] = useState(true);

  const defaultOrigin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";
  const [serverUrl, setServerUrl] = useState(defaultOrigin);
  const [displayName, setDisplayName] = useState("");
  const [color, setColor] = useState("#3B82F6");
  const [inviteCode, setInviteCode] = useState(invite ?? "");

  const [newInviteRole, setNewInviteRole] = useState<"member" | "viewer">("member");
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const saved = await getCircleSession();
      setSession(saved);
      if (saved) {
        const me = await fetchCircleMe(saved.serverUrl, saved.token);
        setMembers(me.members);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not reach your circle server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setBusy(true);
    try {
      const res = await bootstrapCircle({
        serverUrl,
        displayName: displayName.trim(),
        color,
      });
      await saveCircleSession({
        serverUrl,
        user: res.user,
        role: res.user.role,
        token: res.token,
      });
      toast.success("Circle created. You are the owner.");
      await loadSession();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not create circle.");
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !inviteCode.trim()) return;
    setBusy(true);
    try {
      const parsed = parseInviteInput(inviteCode);
      const targetUrl = parsed.serverUrl ?? serverUrl;
      const res = await acceptCircleInvite({
        serverUrl: targetUrl,
        code: parsed.code,
        displayName: displayName.trim(),
        color,
      });
      await saveCircleSession({
        serverUrl: targetUrl,
        user: res.user,
        role: res.user.role,
        token: res.token,
      });
      toast.success("Joined circle.");
      await loadSession();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not accept invite.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvite = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const res = await createCircleInvite({
        serverUrl: session.serverUrl,
        token: session.token,
        role: newInviteRole,
        expiresInHours: 48,
      });
      setCreatedInviteUrl(res.url);
      toast.success("Invite link created (expires in 48 hours).");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not create invite.");
    } finally {
      setBusy(false);
    }
  };

  const handleKick = async (userId: string) => {
    if (!session) return;
    setBusy(true);
    try {
      await kickCircleMember(session.serverUrl, session.token, userId);
      setMembers((prev) => prev.filter((m) => m.id !== userId));
      toast.success("Member removed.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not remove member.");
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    await clearCircleSession();
    setSession(null);
    setMembers([]);
    setCreatedInviteUrl(null);
    toast.message("Disconnected from circle on this device.");
  };

  return (
    <AppShell>
      <AppBar
        title="Circle"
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
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading circle…</p>
        ) : session ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between rounded-md border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                <span
                  className="grid size-10 place-items-center rounded-full text-sm font-semibold text-white"
                  style={{ backgroundColor: session.user.color }}
                >
                  {session.user.displayName.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <p className="text-sm font-medium text-foreground">{session.user.displayName}</p>
                  <p className="text-xs text-muted-foreground capitalize">
                    Role: {session.role} · {session.serverUrl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleLeave()}
                aria-label="Disconnect circle"
                className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
              >
                <LogOut className="size-4" />
              </button>
            </div>

            {session.role === "owner" ? (
              <div>
                <SectionLabel>Invite someone (max 10 members)</SectionLabel>
                <div className="space-y-3 rounded-md border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={newInviteRole}
                      onChange={(e) => setNewInviteRole(e.target.value as "member" | "viewer")}
                      aria-label="Invite role"
                      className="rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground"
                    >
                      <option value="member">Member (can add notes)</option>
                      <option value="viewer">Viewer (read-only)</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCreateInvite()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
                    >
                      <UserPlus className="size-3.5" />
                      Create invite link
                    </button>
                  </div>

                  {createdInviteUrl ? (
                    <div className="flex items-center gap-2 rounded border border-border bg-background p-2 text-xs">
                      <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
                        {createdInviteUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(createdInviteUrl);
                          toast.success("Invite link copied.");
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-border px-2 py-1 text-foreground hover:bg-muted"
                      >
                        <Copy className="size-3.5" />
                        Copy
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div>
              <SectionLabel>Members ({members.length} / 10)</SectionLabel>
              <div className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
                {members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="grid size-8 place-items-center rounded-full text-xs font-semibold text-white"
                        style={{ backgroundColor: m.color }}
                      >
                        {m.displayName.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-sm text-foreground">{m.displayName}</p>
                        <p className="text-xs text-muted-foreground capitalize">{m.role}</p>
                      </div>
                    </div>
                    {session.role === "owner" && m.id !== session.user.id ? (
                      <button
                        type="button"
                        aria-label={`Remove ${m.displayName}`}
                        disabled={busy}
                        onClick={() => void handleKick(m.id)}
                        className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <UserX className="size-4" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-3 rounded-md border border-border bg-card p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Users className="size-4 text-primary" />
                <span>Your Circle Profile</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground" htmlFor="circle-name">
                    Display name
                  </label>
                  <input
                    id="circle-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs text-muted-foreground"
                    htmlFor="circle-color"
                  >
                    Highlight color
                  </label>
                  <input
                    id="circle-color"
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background p-1"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground" htmlFor="circle-url">
                  Sync server URL
                </label>
                <input
                  id="circle-url"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
            </div>

            <form
              onSubmit={(e) => void handleAcceptInvite(e)}
              className="space-y-3 rounded-md border border-border bg-card p-4"
            >
              <p className="text-sm font-medium text-foreground">Join with an invite</p>
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Paste invite link or code"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
              <button
                type="submit"
                disabled={busy || !displayName.trim() || !inviteCode.trim()}
                className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                Join circle
              </button>
            </form>

            <form
              onSubmit={(e) => void handleBootstrap(e)}
              className="space-y-3 rounded-md border border-border bg-card p-4"
            >
              <p className="text-sm font-medium text-foreground">Or start a new circle</p>
              <p className="text-xs text-muted-foreground">
                Creates the owner profile on this sync server so you can invite up to 9 others.
              </p>
              <button
                type="submit"
                disabled={busy || !displayName.trim()}
                className="rounded-md border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Create circle as owner
              </button>
            </form>
          </div>
        )}
      </Screen>
    </AppShell>
  );
}
