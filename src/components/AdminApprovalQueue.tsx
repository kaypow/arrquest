"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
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
  onFlash: (type: "success" | "error", text: string) => void;
}

function parseSettings(raw: string): StoredServiceSettings {
  try {
    return (JSON.parse(raw) || {}) as StoredServiceSettings;
  } catch {
    return {};
  }
}

export function AdminApprovalQueue({
  requests,
  services,
  onUpdated,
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

  const actionable = requests.filter(
    (r) => r.status === "pending" || r.status === "failed"
  );
  const history = requests.filter(
    (r) => r.status !== "pending" && r.status !== "failed"
  );

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Pending &amp; Failed Queue ({actionable.length})
            </h2>
            <p className="panel-desc">
              Approve requests to send them straight to Sonarr or Radarr (with
              optional profile/folder overrides), or decline with a reason.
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
              <h2 className="panel-title">Recent Decisions ({history.length})</h2>
            </div>
          </div>

          <div className="service-list">
            {history.slice(0, 15).map((req) => (
              <div key={req.id} className="service-row">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong>{req.title}</strong>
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
                      ) : (
                        <>
                          <Download size={12} /> Processing
                        </>
                      )}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
                    Requested by {req.requester_username}
                    {req.service_name ? ` • ${req.service_name}` : ""}
                    {req.decision_note ? ` • ${req.decision_note}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
