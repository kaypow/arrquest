"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Download, Loader2, Plus } from "lucide-react";
import type {
  AvailabilityStatus,
  DiscoverMediaType,
  SeasonSummary,
} from "@/lib/tmdb/client";

interface RequestActionPanelProps {
  mediaType: DiscoverMediaType;
  externalId: string;
  tvdbId: string | null;
  isAnime?: boolean;
  title: string;
  year: number | null;
  posterUrl: string | null;
  availabilityStatus: AvailabilityStatus;
  seasons: SeasonSummary[];
  isAutoApproved: boolean;
}

export function RequestActionPanel({
  mediaType,
  externalId,
  tvdbId,
  isAnime = false,
  title,
  year,
  posterUrl,
  availabilityStatus,
  seasons,
  isAutoApproved,
}: RequestActionPanelProps) {
  const router = useRouter();
  const missingSeasons = seasons
    .filter((s) => !s.availableOnPlex)
    .map((s) => s.seasonNumber);

  const [selectedSeasons, setSelectedSeasons] = useState<number[]>(missingSeasons);
  const [submitting, setSubmitting] = useState(false);
  const [submittedStatus, setSubmittedStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function toggleSeason(seasonNum: number) {
    setSelectedSeasons((prev) =>
      prev.includes(seasonNum)
        ? prev.filter((n) => n !== seasonNum)
        : [...prev, seasonNum].sort((a, b) => a - b)
    );
  }

  async function handleSubmit() {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaType,
          externalId,
          tvdbId,
          isAnime,
          title,
          year,
          posterUrl,
          ...(mediaType === "tv" ? { seasons: selectedSeasons } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to submit request");
      }
      setSubmittedStatus(data.request.status);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Request failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (availabilityStatus === "available") {
    return (
      <span
        className="badge badge-green"
        style={{ padding: "8px 14px", fontSize: 13 }}
      >
        <CheckCircle2 size={15} />
        Already available on Plex
      </span>
    );
  }

  if (submittedStatus || availabilityStatus === "pending" || availabilityStatus === "processing") {
    const activeStatus = submittedStatus || availabilityStatus;
    return (
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <span
          className={`badge ${
            activeStatus === "processing" || activeStatus === "approved"
              ? "badge-amber"
              : activeStatus === "failed"
              ? "badge-red"
              : "badge-neutral"
          }`}
          style={{ padding: "8px 14px", fontSize: 13 }}
        >
          {activeStatus === "processing" || activeStatus === "approved" ? (
            <>
              <Download size={15} /> Sent to {mediaType === "movie" ? "Radarr" : "Sonarr"}
            </>
          ) : activeStatus === "failed" ? (
            <>Failed — check Admin Queue</>
          ) : (
            <>
              <Clock size={15} /> Pending Admin Approval
            </>
          )}
        </span>
        <Link href="/requests" className="btn btn-secondary" style={{ fontSize: 13 }}>
          View My Requests
        </Link>
      </div>
    );
  }

  return (
    <div style={{ width: "100%" }}>
      {mediaType === "tv" && missingSeasons.length > 0 && (
        <div
          style={{
            marginBottom: 14,
            padding: "12px 14px",
            borderRadius: "var(--radius-md)",
            background: "rgba(15, 18, 26, 0.72)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginBottom: 10,
              fontSize: 13,
              color: "var(--text-secondary)",
            }}
          >
            <span>Select seasons to request:</span>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: "2px 8px", fontSize: 12 }}
              onClick={() =>
                setSelectedSeasons(
                  selectedSeasons.length === missingSeasons.length
                    ? []
                    : missingSeasons
                )
              }
            >
              {selectedSeasons.length === missingSeasons.length
                ? "Clear all"
                : "Select all missing"}
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {seasons.map((season) => {
              const checked = selectedSeasons.includes(season.seasonNumber);
              return (
                <button
                  key={season.seasonNumber}
                  type="button"
                  disabled={season.availableOnPlex}
                  onClick={() => toggleSeason(season.seasonNumber)}
                  className={`filter-pill ${checked ? "active" : ""}`}
                  style={
                    season.availableOnPlex
                      ? { opacity: 0.5, cursor: "not-allowed" }
                      : undefined
                  }
                >
                  S{season.seasonNumber}
                  {season.availableOnPlex ? " (On Plex)" : ""}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
        <button
          type="button"
          id="btn-request-media"
          className="btn btn-primary"
          disabled={
            submitting ||
            (mediaType === "tv" &&
              missingSeasons.length > 0 &&
              selectedSeasons.length === 0)
          }
          onClick={handleSubmit}
        >
          {submitting ? (
            <>
              <Loader2 size={16} className="spin" />
              <span>Submitting…</span>
            </>
          ) : (
            <>
              <Plus size={16} />
              <span>
                {mediaType === "movie"
                  ? "Request Movie"
                  : selectedSeasons.length === missingSeasons.length
                  ? "Request All Missing Seasons"
                  : `Request ${selectedSeasons.length} Season${
                      selectedSeasons.length === 1 ? "" : "s"
                    }`}
              </span>
            </>
          )}
        </button>

        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {isAutoApproved
            ? `Auto-approved → sends directly to ${
                mediaType === "movie" ? "Radarr" : "Sonarr"
              }`
            : "Queued for admin approval"}
        </span>
      </div>

      {errorMsg && (
        <div
          className="feedback-banner feedback-error"
          style={{ marginTop: 12, marginBottom: 0 }}
          role="alert"
        >
          {errorMsg}
        </div>
      )}
    </div>
  );
}
