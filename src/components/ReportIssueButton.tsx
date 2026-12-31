"use client";

import { useState } from "react";
import { Flag, X } from "lucide-react";
import type { DiscoverMediaType } from "@/lib/tmdb/client";

interface ReportIssueButtonProps {
  mediaType: DiscoverMediaType;
  externalId: string;
  title: string;
}

const ISSUE_TYPES = [
  { id: "audio", label: "Bad / out-of-sync audio" },
  { id: "subtitles", label: "Missing or broken subtitles" },
  { id: "video", label: "Video quality / playback glitch" },
  { id: "wrong_media", label: "Wrong movie or episode" },
  { id: "other", label: "Other issue" },
] as const;

export function ReportIssueButton({
  mediaType,
  externalId,
  title,
}: ReportIssueButtonProps) {
  const [open, setOpen] = useState(false);
  const [issueType, setIssueType] = useState<string>("audio");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaType,
          externalId,
          title,
          issueType,
          description,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit issue");
      setDone(true);
      setDescription("");
      setTimeout(() => {
        setOpen(false);
        setDone(false);
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to report issue");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        id="btn-report-issue"
        className="btn btn-secondary"
        onClick={() => setOpen(true)}
      >
        <Flag size={15} />
        <span>Report Issue</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="issue-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            background: "rgba(0, 0, 0, 0.72)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div className="panel" style={{ width: "100%", maxWidth: 460 }}>
            <div className="panel-header">
              <h2 id="issue-modal-title" className="panel-title">
                Report issue with {title}
              </h2>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {done ? (
              <div className="feedback-banner feedback-success">
                Issue reported! An admin has been notified.
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                <div className="field" style={{ marginBottom: 14 }}>
                  <label htmlFor="issue-type">Issue Type</label>
                  <select
                    id="issue-type"
                    className="select"
                    value={issueType}
                    onChange={(e) => setIssueType(e.target.value)}
                  >
                    {ISSUE_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field" style={{ marginBottom: 16 }}>
                  <label htmlFor="issue-desc">Details</label>
                  <textarea
                    id="issue-desc"
                    className="input"
                    rows={3}
                    required
                    minLength={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. English subtitles are out of sync around minute 40"
                    style={{ resize: "vertical" }}
                  />
                </div>

                {error && (
                  <div className="feedback-banner feedback-error" role="alert">
                    {error}
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                  >
                    {submitting ? "Sending…" : "Submit Issue"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
