"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { StoredServiceSettings } from "@/lib/adapters/factory";
import type { MediaRequestWithUser } from "@/lib/requests/engine";

interface ServiceSummary {
  id: number;
  name: string;
  adapter_type: string;
  media_type: string;
  settings_json: string;
}

interface AdminApprovalQueueProps {
  requests: MediaRequestWithUser[];
  services: ServiceSummary[];
  onUpdated: (updated: MediaRequestWithUser) => void;
  onDeleted: (deletedId: number) => void;
  onFlash: (type: "success" | "error", text: string) => void;
}

function parseSettings(raw: string): StoredServiceSettings {
  try {
    return (JSON.parse(raw) || {}) as StoredServiceSettings;
  } catch {
    return {};
  }
}

function formatRequestDate(raw: string): string {
  const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

type HistoryStatusFilter = "all" | "processing" | "available" | "declined";
type HistoryPageSize = 25 | 50 | 100 | "all";

export function AdminApprovalQueue({
  requests,
  services,
  onUpdated,
  onDeleted,
  onFlash,
}: AdminApprovalQueueProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [overrides, setOverrides] = useState<
    Record<
      number,
      {
        serviceId?: number;
        qualityProfileId?: number;
        rootFolderPath?: string;
        isAnime?: boolean;
      }
    >
  >({});
  const [historyStatus, setHistoryStatus] = useState<HistoryStatusFilter>("all");
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState<HistoryPageSize>(25);

  async function handleApprove(req: MediaRequestWithUser) {
    setBusyId(req.id);
    try {
      const ov = overrides[req.id] || {};
      const res = await fetch(`/api/admin/requests/${req.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(ov.serviceId ? { serviceId: ov.serviceId } : {}),
          ...(ov.qualityProfileId ? { qualityProfileId: ov.qualityProfileId } : {}),
          ...(ov.rootFolderPath ? { rootFolderPath: ov.rootFolderPath } : {}),
          ...(ov.isAnime !== undefined ? { isAnime: ov.isAnime } : {}),
          ...(notes[req.id]?.trim() ? { note: notes[req.id].trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Approval failed");
      onUpdated(data.request as MediaRequestWithUser);
      if (data.request.status === "failed") {
        onFlash("error", data.request.decision_note || "Dispatch to *arr failed.");
      } else {
        onFlash("success", `Approved "${req.title}" and sent to *arr.`);
      }
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Approval failed");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecline(req: MediaRequestWithUser) {
    setBusyId(req.id);
    try {
      const res = await fetch(`/api/admin/requests/${req.id}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(notes[req.id]?.trim() ? { note: notes[req.id].trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Decline failed");
      onUpdated(data.request as MediaRequestWithUser);
      onFlash("success", `Declined "${req.title}".`);
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Decline failed");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(req: MediaRequestWithUser) {
    setBusyId(req.id);
    try {
      const res = await fetch(`/api/requests/${req.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Cancel failed");
      onDeleted(req.id);
      onFlash("success", `Canceled request for "${req.title}".`);
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setBusyId(null);
    }
  }

  const actionable = useMemo(
    () => requests.filter((r) => r.status === "pending" || r.status === "failed"),
    [requests]
  );
  const history = useMemo(
    () => requests.filter((r) => r.status !== "pending" && r.status !== "failed"),
    [requests]
  );

  const historyCounts = useMemo(() => {
    let processing = 0;
    let available = 0;
    let declined = 0;
    for (const r of history) {
      if (r.status === "processing" || r.status === "approved") {
        processing += 1;
      } else if (r.status === "available") {
        available += 1;
      } else if (r.status === "declined") {
        declined += 1;
      }
    }
    return {
      all: history.length,
      processing,
      available,
      declined,
    };
  }, [history]);

  const filteredHistory = useMemo(() => {
    const query = historySearch.trim().toLowerCase();
    return history.filter((r) => {
      if (historyStatus === "processing") {
        if (r.status !== "processing" && r.status !== "approved") return false;
      } else if (historyStatus !== "all" && r.status !== historyStatus) {
        return false;
      }

      if (!query) return true;
      const haystack = [
        r.title,
        r.requester_username,
        r.decider_username ?? "",
        r.service_name ?? "",
        r.decision_note ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [history, historyStatus, historySearch]);

  const totalPages =
    historyPageSize === "all"
      ? 1
      : Math.max(1, Math.ceil(filteredHistory.length / historyPageSize));
  const safePage = Math.min(historyPage, totalPages);
  const pageStartIndex =
    historyPageSize === "all" ? 0 : (safePage - 1) * historyPageSize;
  const visibleHistory =
    historyPageSize === "all"
      ? filteredHistory
      : filteredHistory.slice(pageStartIndex, pageStartIndex + historyPageSize);

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Pending &amp; Failed Queue ({actionable.length})
            </h2>
            <p className="panel-desc">
              Approve pending requests to send them to Sonarr or Radarr (with
              optional profile/folder overrides), decline with a reason, or retry
              or cancel failed dispatches.
            </p>
          </div>
        </div>

        {actionable.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
            No pending or failed requests right now.
          </p>
        ) : (
          <div className="service-list">
            {actionable.map((req) => {
              const matchingServices = services.filter(
                (s) => s.media_type === req.media_type
              );
              const selectedServiceId =
                overrides[req.id]?.serviceId ?? matchingServices[0]?.id;
              const activeService = matchingServices.find(
                (s) => s.id === selectedServiceId
              );
              const parsedSettings = activeService
                ? parseSettings(activeService.settings_json)
                : {};
              const profiles = parsedSettings.qualityProfiles || [];
              const folders = parsedSettings.rootFolders || [];

              return (
                <div
                  key={req.id}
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
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Link
                          href={`/media/${req.media_type}/${req.external_id}`}
                          style={{ fontWeight: 600, fontSize: 15 }}
                        >
                          {req.title}
                          {req.year ? ` (${req.year})` : ""}
                        </Link>
                        <span
                          className={`badge ${
                            req.status === "failed" ? "badge-red" : "badge-amber"
                          }`}
                        >
                          {req.status === "failed" ? (
                            <>
                              <AlertTriangle size={12} /> Failed
                            </>
                          ) : (
                            <>
                              <Clock size={12} /> Pending
                            </>
                          )}
                        </span>
                        {req.media_type === "tv" &&
                          (overrides[req.id]?.isAnime ?? Boolean(req.is_anime)) && (
                            <span className="badge badge-amber">Anime</span>
                          )}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: "var(--text-muted)",
                          marginTop: 4,
                        }}
                      >
                        Requested by <strong>{req.requester_username}</strong> •{" "}
                        {req.media_type === "movie" ? "Movie" : "TV Series"}
                        {req.seasons.length > 0
                          ? ` • Seasons ${req.seasons.join(", ")}`
                          : ""}
                      </div>
                      {req.decision_note && (
                        <div
                          style={{
                            fontSize: 13,
                            color: "#ff9c9a",
                            marginTop: 4,
                          }}
                        >
                          {req.decision_note}
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyId === req.id}
                        onClick={() => handleApprove(req)}
                      >
                        {req.status === "failed" ? (
                          <>
                            <RefreshCw size={14} /> Retry Dispatch
                          </>
                        ) : (
                          <>
                            <Check size={14} /> Approve
                          </>
                        )}
                      </button>

                      {req.status === "pending" && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={busyId === req.id}
                          onClick={() => handleDecline(req)}
                        >
                          <X size={14} /> Decline
                        </button>
                      )}

                      {req.status === "failed" && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={busyId === req.id}
                          onClick={() => handleCancel(req)}
                        >
                          <Trash2 size={14} /> Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="form-grid" style={{ marginTop: 12 }}>
                    {matchingServices.length > 0 && (
                      <div className="field">
                        <label>Target *arr Instance</label>
                        <select
                          className="select"
                          value={selectedServiceId ?? ""}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [req.id]: {
                                ...prev[req.id],
                                serviceId: Number(e.target.value),
                              },
                            }))
                          }
                        >
                          {matchingServices.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.adapter_type})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {profiles.length > 0 && (
                      <div className="field">
                        <label>Quality Profile Override</label>
                        <select
                          className="select"
                          value={overrides[req.id]?.qualityProfileId ?? ""}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [req.id]: {
                                ...prev[req.id],
                                qualityProfileId: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              },
                            }))
                          }
                        >
                          <option value="">Service Default</option>
                          {profiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {folders.length > 0 && (
                      <div className="field">
                        <label>Root Folder Override</label>
                        <select
                          className="select"
                          value={overrides[req.id]?.rootFolderPath ?? ""}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [req.id]: {
                                ...prev[req.id],
                                rootFolderPath: e.target.value || undefined,
                              },
                            }))
                          }
                        >
                          <option value="">Service Default</option>
                          {folders.map((f) => (
                            <option key={f.id} value={f.path}>
                              {f.path}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {req.media_type === "tv" && (
                      <div className="field">
                        <label>Sonarr Series Type</label>
                        <select
                          className="select"
                          value={
                            (overrides[req.id]?.isAnime ?? Boolean(req.is_anime))
                              ? "anime"
                              : "standard"
                          }
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [req.id]: {
                                ...prev[req.id],
                                isAnime: e.target.value === "anime",
                              },
                            }))
                          }
                        >
                          <option value="standard">Standard TV</option>
                          <option value="anime">Anime (seriesType: anime)</option>
                        </select>
                      </div>
                    )}

                    <div className="field">
                      <label>Optional Note / Decline Reason</label>
                      <input
                        className="input"
                        value={notes[req.id] || ""}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="e.g. Grabbing 4K or Not out digitally yet"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Request History ({history.length})</h2>
              <p className="panel-desc">
                Browse all approved, processing, available, and declined requests.
              </p>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div
              className="filter-pills"
              role="group"
              aria-label="Filter history by status"
              style={{ marginTop: 0 }}
            >
              {(
                [
                  { id: "all", label: `All (${historyCounts.all})` },
                  {
                    id: "processing",
                    label: `Processing (${historyCounts.processing})`,
                  },
                  {
                    id: "available",
                    label: `Available (${historyCounts.available})`,
                  },
                  {
                    id: "declined",
                    label: `Declined (${historyCounts.declined})`,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`filter-pill ${
                    historyStatus === opt.id ? "active" : ""
                  }`}
                  onClick={() => {
                    setHistoryStatus(opt.id);
                    setHistoryPage(1);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
              }}
            >
              <div style={{ position: "relative", width: 260, maxWidth: "100%" }}>
                <Search
                  size={14}
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    left: 11,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                    pointerEvents: "none",
                  }}
                />
                <input
                  type="search"
                  className="input"
                  style={{ paddingLeft: 32 }}
                  aria-label="Filter request history"
                  placeholder="Search title, user, service, or note…"
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                />
              </div>

              <select
                className="select"
                style={{ width: 128 }}
                aria-label="Items per page"
                value={historyPageSize === "all" ? "all" : String(historyPageSize)}
                onChange={(e) => {
                  const val = e.target.value;
                  setHistoryPageSize(
                    val === "all" ? "all" : (Number(val) as 25 | 50 | 100)
                  );
                  setHistoryPage(1);
                }}
              >
                <option value="25">25 / page</option>
                <option value="50">50 / page</option>
                <option value="100">100 / page</option>
                <option value="all">Show all</option>
              </select>
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
              No matching requests in history.
            </p>
          ) : (
            <div className="service-list">
              {visibleHistory.map((req) => {
                const formattedDate = formatRequestDate(req.created_at);
                return (
                  <div key={req.id} className="service-row">
                    <div>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Link
                          href={`/media/${req.media_type}/${req.external_id}`}
                          style={{ fontWeight: 600 }}
                        >
                          {req.title}
                          {req.year ? ` (${req.year})` : ""}
                        </Link>
                        <span
                          className={`badge ${
                            req.status === "available"
                              ? "badge-green"
                              : req.status === "declined"
                              ? "badge-red"
                              : "badge-amber"
                          }`}
                        >
                          {req.status === "available" ? (
                            <>
                              <CheckCircle2 size={12} /> Available
                            </>
                          ) : req.status === "declined" ? (
                            <>
                              <XCircle size={12} /> Declined
                            </>
                          ) : req.status === "approved" ? (
                            <>
                              <Download size={12} /> Approved
                            </>
                          ) : (
                            <>
                              <Download size={12} /> Processing
                            </>
                          )}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: "var(--text-muted)",
                          marginTop: 4,
                        }}
                      >
                        Requested by {req.requester_username} •{" "}
                        {req.media_type === "movie" ? "Movie" : "TV Series"}
                        {req.seasons.length > 0
                          ? ` • Seasons ${req.seasons.join(", ")}`
                          : ""}
                        {req.service_name ? ` • ${req.service_name}` : ""}
                        {formattedDate ? ` • ${formattedDate}` : ""}
                        {req.decision_note ? ` • ${req.decision_note}` : ""}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredHistory.length > 0 && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                marginTop: 16,
                paddingTop: 14,
                borderTop: "1px solid var(--border-subtle)",
                fontSize: 13,
                color: "var(--text-muted)",
              }}
            >
              <span>
                Showing {pageStartIndex + 1}–
                {pageStartIndex + visibleHistory.length} of{" "}
                {filteredHistory.length}
                {filteredHistory.length !== history.length
                  ? ` (${history.length} total)`
                  : ""}
              </span>

              {historyPageSize !== "all" && totalPages > 1 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: "6px 12px", fontSize: 13 }}
                    disabled={safePage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} />
                    <span>Previous</span>
                  </button>
                  <span style={{ padding: "0 4px" }}>
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: "6px 12px", fontSize: 13 }}
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setHistoryPage((p) => Math.min(totalPages, p + 1))
                    }
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: 13 }}
                    onClick={() => {
                      setHistoryPageSize("all");
                      setHistoryPage(1);
                    }}
                  >
                    Show All
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}
