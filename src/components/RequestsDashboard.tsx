"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Trash2,
  Tv,
  XCircle,
} from "lucide-react";
import { saveLastBrowseUrl } from "@/lib/navigation-history";
import type { MediaRequestWithUser, RequestStatus } from "@/lib/requests/engine";

interface RequestsDashboardProps {
  initialRequests: MediaRequestWithUser[];
  isAdmin?: boolean;
}

function StatusBadge({ status }: { status: RequestStatus }) {
  switch (status) {
    case "available":
      return (
        <span className="badge badge-green">
          <CheckCircle2 size={12} /> Available
        </span>
      );
    case "processing":
    case "approved":
      return (
        <span className="badge badge-amber">
          <Download size={12} /> {status === "approved" ? "Approved" : "Processing"}
        </span>
      );
    case "declined":
      return (
        <span className="badge badge-red">
          <XCircle size={12} /> Declined
        </span>
      );
    case "failed":
      return (
        <span className="badge badge-red">
          <AlertTriangle size={12} /> Failed
        </span>
      );
    default:
      return (
        <span className="badge badge-neutral">
          <Clock size={12} /> Pending Approval
        </span>
      );
  }
}

export function RequestsDashboard({
  initialRequests,
  isAdmin = false,
}: RequestsDashboardProps) {
  const [requests, setRequests] = useState<MediaRequestWithUser[]>(initialRequests);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    saveLastBrowseUrl("/requests");
  }, []);

  async function handleCancel(id: number) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/requests/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not cancel request");
      }
      setRequests((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">My Requests</h1>
          <p className="page-subtitle">
            Track the approval and download status of titles you&apos;ve requested.
          </p>
        </div>
        <Link href="/" className="btn btn-primary">
          Browse &amp; Request More
        </Link>
      </div>

      {error && (
        <div className="feedback-banner feedback-error" role="alert">
          {error}
        </div>
      )}

      {requests.length === 0 ? (
        <section className="panel">
          <h2 className="panel-title">No requests yet</h2>
          <p className="panel-desc" style={{ marginBottom: 16 }}>
            Search for a movie or TV show on the Discover page to submit your
            first request.
          </p>
          <Link href="/" className="btn btn-secondary">
            Go to Discover
          </Link>
        </section>
      ) : (
        <div className="service-list">
          {requests.map((req) => (
            <div key={req.id} className="service-row">
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <Link
                  href={`/media/${req.media_type}/${req.external_id}`}
                  style={{
                    width: 48,
                    height: 72,
                    borderRadius: 8,
                    overflow: "hidden",
                    background: "var(--bg-input)",
                    border: "1px solid var(--border-subtle)",
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--text-muted)",
                  }}
                >
                  {req.poster_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={req.poster_url}
                      alt={req.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : req.media_type === "movie" ? (
                    <Film size={20} />
                  ) : (
                    <Tv size={20} />
                  )}
                </Link>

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
                    <StatusBadge status={req.status} />
                  </div>

                  <div
                    style={{
                      fontSize: 13,
                      color: "var(--text-muted)",
                      marginTop: 4,
                    }}
                  >
                    {req.media_type === "movie" ? "Movie" : "TV Series"}
                    {req.seasons.length > 0
                      ? ` • Seasons ${req.seasons.join(", ")}`
                      : ""}
                    {req.service_name ? ` • Routed to ${req.service_name}` : ""}
                  </div>

                  {req.decision_note && (
                    <div
                      style={{
                        fontSize: 13,
                        color: "var(--text-secondary)",
                        marginTop: 4,
                      }}
                    >
                      Note: {req.decision_note}
                    </div>
                  )}
                </div>
              </div>

              {(req.status === "pending" ||
                (isAdmin && req.status === "failed")) && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busyId === req.id}
                  onClick={() => handleCancel(req.id)}
                >
                  <Trash2 size={14} />
                  <span>Cancel</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
