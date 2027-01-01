"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Clock,
  Flag,
  Inbox,
  PlugZap,
  Plus,
  RefreshCw,
  Save,
  Server,
  Shield,
  Trash2,
  Tv,
} from "lucide-react";
import { AdminApprovalQueue } from "@/components/AdminApprovalQueue";
import { AdminIssuesTab, type IssueRow } from "@/components/AdminIssuesTab";
import { AdminNotificationsTab } from "@/components/AdminNotificationsTab";
import { SonarrAnimeSettings } from "@/components/SonarrAnimeSettings";
import { ADAPTER_CATALOG, type ServiceAdapterType } from "@/lib/adapters/types";
import type {
  EffectiveApprovalMode,
  GlobalApprovalMode,
  UserApprovalOverride,
  UserRole,
} from "@/lib/permissions";
import type { MediaRequestWithUser } from "@/lib/requests/engine";

interface AdminUserRow {
  id: number;
  username: string;
  email: string | null;
  role: UserRole;
  approval_override: UserApprovalOverride;
  is_active: boolean;
  effective_approval_mode: EffectiveApprovalMode;
}

interface ServiceRow {
  id: number;
  name: string;
  adapter_type: ServiceAdapterType;
  media_type: string;
  base_url: string;
  is_default: boolean;
  is_enabled: boolean;
  settings_json: string;
}

interface SettingsState {
  approvalMode: GlobalApprovalMode;
  plexServerUrl: string;
  plexMachineId: string;
  plexServerName: string;
  hasTmdbApiKey: boolean;
}

type AdminTab = "queue" | "issues" | "approvals" | "plex" | "services" | "notifications";

export function AdminConsole({
  currentUserId,
  appVersion,
}: {
  currentUserId: number;
  appVersion: string;
}) {
  const [tab, setTab] = useState<AdminTab>("queue");
  const [settings, setSettings] = useState<SettingsState>({
    approvalMode: "manual",
    plexServerUrl: "",
    plexMachineId: "",
    plexServerName: "",
    hasTmdbApiKey: false,
  });
  const [tmdbApiKeyInput, setTmdbApiKeyInput] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [requests, setRequests] = useState<MediaRequestWithUser[]>([]);
  const [issues, setIssues] = useState<IssueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingServiceId, setTestingServiceId] = useState<number | null>(null);
  const [syncingPlex, setSyncingPlex] = useState(false);
  const [plexSync, setPlexSync] = useState<{
    lastSyncAt: string | null;
    movieCount: number;
    showCount: number;
  }>({
    lastSyncAt: null,
    movieCount: 0,
    showCount: 0,
  });
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [newService, setNewService] = useState({
    name: "Radarr",
    adapterType: "radarr" as ServiceAdapterType,
    baseUrl: "http://192.168.1.10:7878",
    apiKey: "",
    isDefault: true,
  });

  useEffect(() => {
    let active = true;
    async function fetchInitial() {
      try {
        const [settingsRes, usersRes, servicesRes, syncRes, reqsRes, issuesRes] =
          await Promise.all([
            fetch("/api/admin/settings"),
            fetch("/api/admin/users"),
            fetch("/api/admin/services"),
            fetch("/api/admin/plex/sync"),
            fetch("/api/requests?scope=all"),
            fetch("/api/issues?scope=all"),
          ]);

        if (!active) return;

        if (settingsRes.ok) {
          setSettings(await settingsRes.json());
        }
        if (usersRes.ok) {
          const uData = await usersRes.json();
          setUsers(uData.users || []);
        }
        if (servicesRes.ok) {
          const sData = await servicesRes.json();
          setServices(sData.services || []);
        }
        if (syncRes.ok) {
          setPlexSync(await syncRes.json());
        }
        if (reqsRes.ok) {
          const rData = await reqsRes.json();
          setRequests(rData.requests || []);
        }
        if (issuesRes.ok) {
          const iData = await issuesRes.json();
          setIssues(iData.issues || []);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void fetchInitial();
    return () => {
      active = false;
    };
  }, []);

  function flash(type: "success" | "error", text: string) {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }

  async function handleTestService(svc: ServiceRow) {
    setTestingServiceId(svc.id);
    try {
      const res = await fetch(`/api/admin/services/${svc.id}/test`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Connection test failed");
      }
      setServices((prev) =>
        prev.map((item) =>
          item.id === svc.id
            ? { ...item, settings_json: JSON.stringify(data.settings) }
            : item
        )
      );
      flash(
        "success",
        `Connected to ${svc.name}${data.version ? ` v${data.version}` : ""} — synced ${data.capabilities.qualityProfiles.length} quality profile(s) & ${data.capabilities.rootFolders.length} root folder(s).`
      );
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "Test failed");
    } finally {
      setTestingServiceId(null);
    }
  }

  async function handleSyncPlex() {
    setSyncingPlex(true);
    try {
      const res = await fetch("/api/admin/plex/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Plex sync failed");
      }
      setPlexSync({
        lastSyncAt: data.lastSyncAt,
        movieCount: data.movieCount,
        showCount: data.showCount,
      });
      flash(
        "success",
        `Synced ${data.syncedMovies} movies and ${data.syncedShows} TV shows from Plex.`
      );
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "Plex sync failed");
    } finally {
      setSyncingPlex(false);
    }
  }

  async function handleGlobalApprovalMode(mode: GlobalApprovalMode) {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalMode: mode }),
      });
      if (!res.ok) throw new Error("Failed to update approval policy");
      const updated = (await res.json()) as SettingsState;
      setSettings(updated);
      // Reload users so inherited effective modes reflect the new global default
      const usersRes = await fetch("/api/admin/users");
      if (usersRes.ok) {
        const uData = await usersRes.json();
        setUsers(uData.users || []);
      }
      flash(
        "success",
        mode === "manual"
          ? "Global default switched to Manual Approval."
          : "Global default switched to Auto-Approve."
      );
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleUserUpdate(
    userId: number,
    patch: {
      role?: UserRole;
      approvalOverride?: UserApprovalOverride;
      isActive?: boolean;
    }
  ) {
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update user");
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? (data.user as AdminUserRow) : u))
      );
      flash("success", `Updated permissions for ${data.user.username}.`);
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "User update failed");
    }
  }

  async function handleSavePlexSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plexServerName: settings.plexServerName,
          plexServerUrl: settings.plexServerUrl,
          plexMachineId: settings.plexMachineId,
          ...(tmdbApiKeyInput.trim() ? { tmdbApiKey: tmdbApiKeyInput.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      setSettings(data);
      setTmdbApiKeyInput("");
      flash("success", "Plex & metadata settings saved.");
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddService(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newService),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add service");
      setServices((prev) => [...prev, data.service as ServiceRow]);
      setNewService((prev) => ({ ...prev, apiKey: "" }));
      flash("success", `Added ${data.service.name} connection.`);
    } catch (err) {
      flash("error", err instanceof Error ? err.message : "Could not add service");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteService(id: number, name: string) {
    const res = await fetch(`/api/admin/services?id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setServices((prev) => prev.filter((s) => s.id !== id));
      flash("success", `Removed ${name}.`);
    } else {
      flash("error", `Failed to remove ${name}.`);
    }
  }

  return (
    <main className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin Settings</h1>
          <p className="page-subtitle">
            Manage approval rules, Plex server access, and connected *arr
            services.
          </p>
        </div>
        <span
          id="admin-app-version"
          className="badge badge-neutral admin-version-badge"
          title={`Arrquest v${appVersion}`}
        >
          Arrquest v{appVersion}
        </span>
      </div>

      <div className="tab-bar" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          id="tab-queue"
          aria-selected={tab === "queue"}
          className={`tab-btn ${tab === "queue" ? "active" : ""}`}
          onClick={() => setTab("queue")}
        >
          <Inbox size={15} />
          <span>
            Approval Queue
            {requests.filter(
              (r) => r.status === "pending" || r.status === "failed"
            ).length > 0
              ? ` (${
                  requests.filter(
                    (r) => r.status === "pending" || r.status === "failed"
                  ).length
                })`
              : ""}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-issues"
          aria-selected={tab === "issues"}
          className={`tab-btn ${tab === "issues" ? "active" : ""}`}
          onClick={() => setTab("issues")}
        >
          <Flag size={15} />
          <span>
            Issues
            {issues.filter((i) => i.status === "open").length > 0
              ? ` (${issues.filter((i) => i.status === "open").length})`
              : ""}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-approvals"
          aria-selected={tab === "approvals"}
          className={`tab-btn ${tab === "approvals" ? "active" : ""}`}
          onClick={() => setTab("approvals")}
        >
          <Shield size={15} />
          <span>Approval Rules &amp; Users</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-plex"
          aria-selected={tab === "plex"}
          className={`tab-btn ${tab === "plex" ? "active" : ""}`}
          onClick={() => setTab("plex")}
        >
          <Tv size={15} />
          <span>Plex &amp; Metadata</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-services"
          aria-selected={tab === "services"}
          className={`tab-btn ${tab === "services" ? "active" : ""}`}
          onClick={() => setTab("services")}
        >
          <Server size={15} />
          <span>*arr Services</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-notifications"
          aria-selected={tab === "notifications"}
          className={`tab-btn ${tab === "notifications" ? "active" : ""}`}
          onClick={() => setTab("notifications")}
        >
          <Bell size={15} />
          <span>Notifications &amp; Webhooks</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`feedback-banner ${
            feedback.type === "success" ? "feedback-success" : "feedback-error"
          }`}
          role="status"
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <section className="panel">
          <p style={{ color: "var(--text-secondary)" }}>Loading configuration…</p>
        </section>
      ) : null}

      {!loading && tab === "queue" && (
        <AdminApprovalQueue
          requests={requests}
          services={services}
          onFlash={flash}
          onUpdated={(updated) =>
            setRequests((prev) =>
              prev.map((r) => (r.id === updated.id ? updated : r))
            )
          }
          onDeleted={(deletedId) =>
            setRequests((prev) => prev.filter((r) => r.id !== deletedId))
          }
        />
      )}

      {!loading && tab === "issues" && (
        <AdminIssuesTab
          issues={issues}
          onFlash={flash}
          onUpdated={(updated) =>
            setIssues((prev) =>
              prev.map((i) => (i.id === updated.id ? updated : i))
            )
          }
        />
      )}

      {!loading && tab === "notifications" && (
        <AdminNotificationsTab onFlash={flash} />
      )}

      {!loading && tab === "approvals" && (
        <>
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Global Default Approval Mode</h2>
                <p className="panel-desc">
                  Applies to all standard users set to &ldquo;Inherit Global&rdquo;.
                  Admins are always auto-approved.
                </p>
              </div>

              <div className="mode-toggle-group" role="group" aria-label="Global approval mode">
                <button
                  type="button"
                  id="btn-global-manual"
                  disabled={saving}
                  className={`mode-option ${
                    settings.approvalMode === "manual" ? "selected-manual" : ""
                  }`}
                  onClick={() => handleGlobalApprovalMode("manual")}
                >
                  Manual Approval (Default)
                </button>
                <button
                  type="button"
                  id="btn-global-auto"
                  disabled={saving}
                  className={`mode-option ${
                    settings.approvalMode === "auto" ? "selected-auto" : ""
                  }`}
                  onClick={() => handleGlobalApprovalMode("auto")}
                >
                  Auto-Approve All
                </button>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Per-User Approval Rules</h2>
                <p className="panel-desc">
                  Override the global default for trusted friends or specific
                  accounts.
                </p>
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Approval Rule</th>
                    <th>Effective Policy</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelf = u.id === currentUserId;
                    return (
                      <tr key={u.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{u.username}</div>
                          {u.email && (
                            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                              {u.email}
                            </div>
                          )}
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ width: 120 }}
                            disabled={isSelf}
                            value={u.role}
                            aria-label={`Role for ${u.username}`}
                            onChange={(e) =>
                              handleUserUpdate(u.id, {
                                role: e.target.value as UserRole,
                              })
                            }
                          >
                            <option value="user">User</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ width: 185 }}
                            disabled={u.role === "admin"}
                            value={u.approval_override}
                            aria-label={`Approval rule for ${u.username}`}
                            onChange={(e) =>
                              handleUserUpdate(u.id, {
                                approvalOverride: e.target
                                  .value as UserApprovalOverride,
                              })
                            }
                          >
                            <option value="inherit">
                              Inherit Global ({settings.approvalMode})
                            </option>
                            <option value="auto">Always Auto-Approve</option>
                            <option value="manual">Always Manual</option>
                          </select>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              u.effective_approval_mode === "auto"
                                ? "badge-green"
                                : "badge-amber"
                            }`}
                          >
                            {u.effective_approval_mode === "auto" ? (
                              <>
                                <CheckCircle2 size={13} /> Auto-Approve
                              </>
                            ) : (
                              <>
                                <Clock size={13} /> Manual
                              </>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {!loading && tab === "plex" && (
        <>
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Plex Media Server &amp; TMDB</h2>
              <p className="panel-desc">
                Used to verify server membership on sign-in, sync your Plex
                library, and search TMDB metadata.
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePlexSettings}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="plex-server-name">Plex Server Name</label>
                <input
                  id="plex-server-name"
                  className="input"
                  value={settings.plexServerName}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, plexServerName: e.target.value }))
                  }
                  placeholder="My Synology Plex"
                />
              </div>

              <div className="field">
                <label htmlFor="plex-server-url">Plex Server Local URL</label>
                <input
                  id="plex-server-url"
                  className="input"
                  value={settings.plexServerUrl}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, plexServerUrl: e.target.value }))
                  }
                  placeholder="http://192.168.1.10:32400"
                />
              </div>

              <div className="field">
                <label htmlFor="plex-machine-id">
                  Plex Machine ID (for membership verification)
                </label>
                <input
                  id="plex-machine-id"
                  className="input"
                  value={settings.plexMachineId}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, plexMachineId: e.target.value }))
                  }
                  placeholder="Auto-populated on first admin Plex login"
                />
              </div>

              <div className="field">
                <label htmlFor="tmdb-api-key">
                  TMDB API Key{" "}
                  {settings.hasTmdbApiKey ? (
                    <span style={{ color: "var(--success)" }}>(Saved)</span>
                  ) : null}
                </label>
                <input
                  id="tmdb-api-key"
                  type="password"
                  className="input"
                  value={tmdbApiKeyInput}
                  onChange={(e) => setTmdbApiKeyInput(e.target.value)}
                  placeholder={
                    settings.hasTmdbApiKey
                      ? "Leave blank to keep existing encrypted key"
                      : "Paste your TMDB v3 API key"
                  }
                />
              </div>
            </div>

            <div style={{ marginTop: 20 }}>
              <button
                type="submit"
                id="btn-save-plex"
                className="btn btn-primary"
                disabled={saving}
              >
                <Save size={15} />
                <span>Save Plex &amp; Metadata Settings</span>
              </button>
            </div>
          </form>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Plex Library Availability Sync</h2>
              <p className="panel-desc">
                Scans your Plex Movie and TV libraries (including available
                seasons) to display &ldquo;On Plex&rdquo; and &ldquo;Partial&rdquo;
                badges across Discover and search.
              </p>
            </div>

            <button
              type="button"
              id="btn-sync-plex"
              className="btn btn-secondary"
              disabled={syncingPlex}
              onClick={handleSyncPlex}
            >
              <RefreshCw size={15} className={syncingPlex ? "spin" : undefined} />
              <span>{syncingPlex ? "Syncing Library…" : "Sync Plex Library Now"}</span>
            </button>
          </div>

          <div className="checklist-grid">
            <div className="status-row">
              <span>Movies Indexed</span>
              <span className="badge badge-neutral">{plexSync.movieCount}</span>
            </div>
            <div className="status-row">
              <span>TV Shows Indexed</span>
              <span className="badge badge-neutral">{plexSync.showCount}</span>
            </div>
            <div className="status-row">
              <span>Last Synced</span>
              <span className="badge badge-neutral">
                {plexSync.lastSyncAt
                  ? new Date(plexSync.lastSyncAt).toLocaleString()
                  : "Never"}
              </span>
            </div>
          </div>
        </section>
        </>
      )}

      {!loading && tab === "services" && (
        <>
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Add *arr Service Connection</h2>
                <p className="panel-desc">
                  API keys are encrypted at rest with AES-256-GCM. Supports
                  multiple instances per media type.
                </p>
              </div>
            </div>

            <form onSubmit={handleAddService}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="svc-adapter">Service Adapter</label>
                  <select
                    id="svc-adapter"
                    className="select"
                    value={newService.adapterType}
                    onChange={(e) => {
                      const nextType = e.target.value as ServiceAdapterType;
                      const meta = ADAPTER_CATALOG[nextType];
                      setNewService((s) => ({
                        ...s,
                        adapterType: nextType,
                        name: meta.label,
                        baseUrl: `http://192.168.1.10:${meta.defaultPort}`,
                      }));
                    }}
                  >
                    {Object.entries(ADAPTER_CATALOG).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label} — {meta.description}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="svc-name">Instance Label</label>
                  <input
                    id="svc-name"
                    className="input"
                    required
                    value={newService.name}
                    onChange={(e) =>
                      setNewService((s) => ({ ...s, name: e.target.value }))
                    }
                    placeholder="e.g. Radarr 1080p or Sonarr Anime"
                  />
                </div>

                <div className="field">
                  <label htmlFor="svc-url">Base URL (Local / Docker)</label>
                  <input
                    id="svc-url"
                    type="url"
                    className="input"
                    required
                    value={newService.baseUrl}
                    onChange={(e) =>
                      setNewService((s) => ({ ...s, baseUrl: e.target.value }))
                    }
                    placeholder="http://radarr:7878"
                  />
                </div>

                <div className="field">
                  <label htmlFor="svc-key">API Key</label>
                  <input
                    id="svc-key"
                    type="password"
                    className="input"
                    required
                    value={newService.apiKey}
                    onChange={(e) =>
                      setNewService((s) => ({ ...s, apiKey: e.target.value }))
                    }
                    placeholder="Settings → General → API Key"
                  />
                </div>
              </div>

              <div
                style={{
                  marginTop: 18,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 14,
                    color: "var(--text-secondary)",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={newService.isDefault}
                    onChange={(e) =>
                      setNewService((s) => ({ ...s, isDefault: e.target.checked }))
                    }
                  />
                  Set as default for this media type
                </label>

                <button
                  type="submit"
                  id="btn-add-service"
                  className="btn btn-primary"
                  disabled={saving}
                >
                  <Plus size={15} />
                  <span>Add Service</span>
                </button>
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Configured Services</h2>
                <p className="panel-desc">
                  Prowlarr indexers are managed behind these *arr instances.
                </p>
              </div>
            </div>

            {services.length === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                No *arr services configured yet. Add Sonarr or Radarr above to
                prepare for Phase 3 fulfillment.
              </p>
            ) : (
              <div className="service-list">
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    className="service-row"
                    style={{ flexDirection: "column", alignItems: "stretch" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 12,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            fontWeight: 600,
                          }}
                        >
                          <span>{svc.name}</span>
                          <span className="badge badge-neutral">
                            {svc.adapter_type}
                          </span>
                          {svc.is_default && (
                            <span className="badge badge-amber">Default</span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: 13,
                            color: "var(--text-muted)",
                            marginTop: 4,
                          }}
                        >
                          {svc.base_url}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={testingServiceId === svc.id}
                          onClick={() => handleTestService(svc)}
                        >
                          <PlugZap size={14} />
                          <span>
                            {testingServiceId === svc.id
                              ? "Testing…"
                              : "Test & Sync Profiles"}
                          </span>
                        </button>

                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => handleDeleteService(svc.id, svc.name)}
                        >
                          <Trash2 size={14} />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    {svc.adapter_type === "sonarr" && (
                      <SonarrAnimeSettings
                        serviceId={svc.id}
                        serviceName={svc.name}
                        settingsJson={svc.settings_json}
                        onFlash={flash}
                        onSaved={(nextJson) =>
                          setServices((prev) =>
                            prev.map((item) =>
                              item.id === svc.id
                                ? { ...item, settings_json: nextJson }
                                : item
                            )
                          )
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
