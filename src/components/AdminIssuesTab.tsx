"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Flag, RotateCcw } from "lucide-react";

export interface IssueRow {
  id: number;
  media_type: string;
  external_id: string;
  title: string;
  issue_type: string;
  description: string;
  status: "open" | "resolved";
  reporter_username: string;
  resolver_username: string | null;
  resolution_note: string | null;
  created_at: string;
}

interface AdminIssuesTabProps {
  issues: IssueRow[];
  onUpdated: (updated: IssueRow) => void;
  onFlash: (type: "success" | "error", text: string) => void;
}

export function AdminIssuesTab({
  issues,
  onUpdated,
  onFlash,
}: AdminIssuesTabProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  async function updateStatus(issue: IssueRow, nextStatus: "open" | "resolved") {
    setBusyId(issue.id);
    try {
      const res = await fetch(`/api/admin/issues/${issue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          resolutionNote: notes[issue.id] || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      onUpdated(data.issue as IssueRow);
      onFlash(
        "success",
        nextStatus === "resolved"
          ? `Marked issue on "${issue.title}" as resolved.`
          : `Reopened issue on "${issue.title}".`
      );
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Reported Media Issues ({issues.length})</h2>
          <p className="panel-desc">
            Playback, audio, subtitle, or wrong-file issues reported by Plex users.
          </p>
        </div>
      </div>

      {issues.length === 0 ? (
        <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
          No issues have been reported yet.
        </p>
      ) : (
        <div className="service-list">
          {issues.map((issue) => (
            <div
              key={issue.id}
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
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Link
                      href={`/media/${issue.media_type}/${issue.external_id}`}
                      style={{ fontWeight: 600 }}
                    >
                      {issue.title}
                    </Link>
                    <span className="badge badge-neutral">{issue.issue_type}</span>
                    <span
                      className={`badge ${
                        issue.status === "open" ? "badge-red" : "badge-green"
                      }`}
                    >
                      {issue.status === "open" ? (
                        <>
                          <Flag size={12} /> Open
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={12} /> Resolved
                        </>
                      )}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 6 }}>
                    {issue.description}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    Reported by {issue.reporter_username}
                    {issue.resolution_note ? ` • Note: ${issue.resolution_note}` : ""}
                  </div>
                </div>

                {issue.status === "open" ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <input
                      className="input"
                      style={{ width: 220 }}
                      value={notes[issue.id] || ""}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [issue.id]: e.target.value }))
                      }
                      placeholder="Optional resolution note"
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === issue.id}
                      onClick={() => updateStatus(issue, "resolved")}
                    >
                      <CheckCircle2 size={14} /> Resolve
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyId === issue.id}
                    onClick={() => updateStatus(issue, "open")}
                  >
                    <RotateCcw size={14} /> Reopen
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
