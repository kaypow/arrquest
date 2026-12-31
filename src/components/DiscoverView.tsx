"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Search,
  Settings,
  X,
} from "lucide-react";
import type { MediaSummary } from "@/lib/tmdb/client";
import { MediaCard } from "./MediaCard";

interface DiscoverViewProps {
  isAdmin: boolean;
  isAutoApproved: boolean;
  initialConfigured: boolean;
  initialTrending: MediaSummary[];
  initialPopularMovies: MediaSummary[];
  initialPopularTv: MediaSummary[];
  initialError?: string | null;
}

type SearchFilter = "all" | "movie" | "tv";

export function DiscoverView({
  isAdmin,
  isAutoApproved,
  initialConfigured,
  initialTrending,
  initialPopularMovies,
  initialPopularTv,
  initialError = null,
}: DiscoverViewProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [searchResults, setSearchResults] = useState<MediaSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(initialError);

  useEffect(() => {
    const trimmed = query.trim();
    if (!initialConfigured || trimmed.length < 2) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await fetch(
          `/api/discover/search?q=${encodeURIComponent(trimmed)}&type=${filter}`
        );
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setSearchError(data.error || "Search failed.");
          setSearchResults([]);
        } else {
          setSearchResults(data.results || []);
        }
      } catch {
        if (!cancelled) {
          setSearchError("Network error while searching TMDB.");
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, filter, initialConfigured]);

  const isSearchingMode = query.trim().length >= 2;

  return (
    <>
      <section className="search-hero" aria-labelledby="discover-heading">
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
            <h1 id="discover-heading" className="page-title">
              Find movies &amp; TV shows
            </h1>
            <p className="page-subtitle">
              Browse trending titles or search TMDB to check Plex availability.
            </p>
          </div>

          <span
            className={`badge ${isAutoApproved ? "badge-green" : "badge-amber"}`}
            title="Your effective request approval policy"
          >
            {isAutoApproved ? <CheckCircle2 size={14} /> : <Clock size={14} />}
            {isAutoApproved
              ? "Auto-approve enabled"
              : "Requests require admin approval"}
          </span>
        </div>

        <div className="search-bar">
          {searching ? (
            <Loader2 size={18} className="spin" style={{ color: "var(--accent)" }} />
          ) : (
            <Search size={18} style={{ color: "var(--text-muted)" }} />
          )}
          <input
            id="discover-search-input"
            type="search"
            disabled={!initialConfigured}
            value={query}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              if (next.trim().length < 2) {
                setSearchResults(null);
                setSearchError(null);
              }
            }}
            placeholder={
              initialConfigured
                ? "Search movies and TV shows…"
                : "Configure a TMDB API key in Admin Settings to enable search"
            }
            aria-label="Search movies and TV shows"
          />
          {query && (
            <button
              type="button"
              className="btn btn-ghost"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                setSearchResults(null);
                setSearchError(null);
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {initialConfigured && (
          <div className="filter-pills" role="group" aria-label="Filter media type">
            {(
              [
                { id: "all", label: "All" },
                { id: "movie", label: "Movies" },
                { id: "tv", label: "TV Shows" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`filter-pill ${filter === opt.id ? "active" : ""}`}
                onClick={() => setFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {!initialConfigured && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">TMDB Discovery Not Configured Yet</h2>
              <p className="panel-desc">
                {isAdmin
                  ? "Add a free TMDB API key in Admin Settings → Plex & Metadata to enable live search, trending feeds, and detail pages."
                  : "An administrator needs to configure the TMDB API key before browsing is available."}
              </p>
            </div>
            {isAdmin && (
              <Link href="/admin" className="btn btn-primary">
                <Settings size={15} />
                <span>Configure TMDB</span>
                <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </section>
      )}

      {searchError && (
        <div className="feedback-banner feedback-error" role="alert">
          {searchError}
        </div>
      )}

      {initialConfigured && isSearchingMode && (
        <section className="media-section" aria-labelledby="search-results-heading">
          <div className="media-section-header">
            <h2 id="search-results-heading" className="media-section-title">
              Results for &ldquo;{query.trim()}&rdquo;
            </h2>
            {searchResults && (
              <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
                {searchResults.length} found
              </span>
            )}
          </div>

          {searching && !searchResults ? (
            <p style={{ color: "var(--text-secondary)" }}>Searching TMDB…</p>
          ) : searchResults && searchResults.length === 0 ? (
            <div className="panel">
              <p style={{ color: "var(--text-secondary)" }}>
                No matching movies or TV shows found. Try another title.
              </p>
            </div>
          ) : (
            <div className="media-grid">
              {(searchResults || []).map((item) => (
                <MediaCard key={`${item.mediaType}-${item.id}`} item={item} />
              ))}
            </div>
          )}
        </section>
      )}

      {initialConfigured && !isSearchingMode && (
        <>
          {(filter === "all" || filter === "movie" || filter === "tv") &&
            initialTrending.length > 0 && (
              <section className="media-section" aria-labelledby="trending-heading">
                <div className="media-section-header">
                  <h2 id="trending-heading" className="media-section-title">
                    Trending This Week
                  </h2>
                </div>
                <div className="media-grid">
                  {initialTrending
                    .filter((item) => filter === "all" || item.mediaType === filter)
                    .map((item) => (
                      <MediaCard key={`${item.mediaType}-${item.id}`} item={item} />
                    ))}
                </div>
              </section>
            )}

          {(filter === "all" || filter === "movie") &&
            initialPopularMovies.length > 0 && (
              <section
                className="media-section"
                aria-labelledby="popular-movies-heading"
              >
                <div className="media-section-header">
                  <h2 id="popular-movies-heading" className="media-section-title">
                    Popular Movies
                  </h2>
                </div>
                <div className="media-grid">
                  {initialPopularMovies.map((item) => (
                    <MediaCard key={`movie-${item.id}`} item={item} />
                  ))}
                </div>
              </section>
            )}

          {(filter === "all" || filter === "tv") && initialPopularTv.length > 0 && (
            <section className="media-section" aria-labelledby="popular-tv-heading">
              <div className="media-section-header">
                <h2 id="popular-tv-heading" className="media-section-title">
                  Popular TV Shows
                </h2>
              </div>
              <div className="media-grid">
                {initialPopularTv.map((item) => (
                  <MediaCard key={`tv-${item.id}`} item={item} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
