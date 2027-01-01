"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  EyeOff,
  Loader2,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { saveLastBrowseUrl } from "@/lib/navigation-history";
import type {
  AvailabilityFilter,
  BrowseMediaType,
  BrowsePreset,
  BrowseSortBy,
  GenreItem,
  MediaSummary,
  WatchProviderItem,
} from "@/lib/tmdb/client";
import { MediaCard } from "./MediaCard";

export interface BrowseFilterState {
  type: BrowseMediaType;
  preset: BrowsePreset;
  genreIds: number[];
  sort: BrowseSortBy;
  decade: string;
  minRating: string;
  lang: string;
  providerId: string;
  region: string;
  availability: AvailabilityFilter;
}

interface BrowseViewProps {
  isAdmin: boolean;
  configured: boolean;
  initialFilters: BrowseFilterState;
  initialResults: MediaSummary[];
  initialTotalResults: number;
  initialNextPage: number | null;
  initialGenres: GenreItem[];
  initialProviders: WatchProviderItem[];
  initialError?: string | null;
}

const DECADE_OPTIONS = [
  { value: "", label: "Any Year" },
  { value: "2026", label: "2026" },
  { value: "2025", label: "2025" },
  { value: "2024", label: "2024" },
  { value: "2020s", label: "2020s" },
  { value: "2010s", label: "2010s" },
  { value: "2000s", label: "2000s" },
  { value: "1990s", label: "1990s" },
  { value: "classic", label: "Classic (Pre-1990)" },
];

const RATING_OPTIONS = [
  { value: "", label: "Any Rating" },
  { value: "6", label: "6.0+" },
  { value: "7", label: "7.0+" },
  { value: "8", label: "8.0+" },
];

const LANGUAGE_OPTIONS = [
  { value: "", label: "Any Language" },
  { value: "en", label: "English" },
  { value: "ja", label: "Japanese" },
  { value: "ko", label: "Korean" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "hi", label: "Hindi" },
  { value: "de", label: "German" },
];

const REGION_OPTIONS = [
  { value: "CA", label: "Canada (CA)" },
  { value: "US", label: "United States (US)" },
  { value: "GB", label: "United Kingdom (GB)" },
  { value: "AU", label: "Australia (AU)" },
];

const AVAILABILITY_OPTIONS: Array<{ value: AvailabilityFilter; label: string }> = [
  { value: "all", label: "All Titles" },
  { value: "not_on_plex", label: "Not on Plex" },
  { value: "on_plex", label: "Already on Plex" },
  { value: "requested", label: "Requested / Pending" },
];

function buildQueryString(f: BrowseFilterState): string {
  const qs = new URLSearchParams();
  if (f.type !== "movie") qs.set("type", f.type);
  if (f.preset !== "discover") qs.set("preset", f.preset);
  if (f.genreIds.length > 0) qs.set("genre", f.genreIds.join(","));
  if (f.sort !== "popularity.desc") qs.set("sort", f.sort);
  if (f.decade) qs.set("decade", f.decade);
  if (f.minRating) qs.set("minRating", f.minRating);
  if (f.lang && f.type !== "anime") qs.set("lang", f.lang);
  if (f.providerId) qs.set("provider", f.providerId);
  if (f.region !== "CA") qs.set("region", f.region);
  if (f.availability !== "all") qs.set("availability", f.availability);
  return qs.toString();
}

function countActiveFilters(f: BrowseFilterState): number {
  let count = 0;
  if (f.genreIds.length > 0) count += f.genreIds.length;
  if (f.sort !== "popularity.desc") count += 1;
  if (f.decade) count += 1;
  if (f.minRating) count += 1;
  if (f.lang && f.type !== "anime") count += 1;
  if (f.providerId) count += 1;
  if (f.availability !== "all") count += 1;
  return count;
}

export function BrowseView({
  isAdmin,
  configured,
  initialFilters,
  initialResults,
  initialTotalResults,
  initialNextPage,
  initialGenres,
  initialProviders,
  initialError = null,
}: BrowseViewProps) {
  const router = useRouter();
  const [filters, setFilters] = useState<BrowseFilterState>(initialFilters);
  const [results, setResults] = useState<MediaSummary[]>(initialResults);
  const [totalResults, setTotalResults] = useState<number>(initialTotalResults);
  const [nextPage, setNextPage] = useState<number | null>(initialNextPage);
  const [genres, setGenres] = useState<GenreItem[]>(initialGenres);
  const [providers, setProviders] = useState<WatchProviderItem[]>(initialProviders);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const reqCounterRef = useRef(0);

  useEffect(() => {
    const qs = buildQueryString(filters);
    saveLastBrowseUrl(qs ? `/browse?${qs}` : "/browse");
  }, [filters]);

  async function applyFilters(
    next: BrowseFilterState,
    options: { includeMeta?: boolean } = {}
  ) {
    setFilters(next);
    const urlQs = buildQueryString(next);
    router.replace(urlQs ? `/browse?${urlQs}` : "/browse", { scroll: false });

    if (!configured) return;

    const reqId = ++reqCounterRef.current;
    setLoading(true);
    setError(null);

    try {
      const apiQs = new URLSearchParams(urlQs);
      apiQs.set("type", next.type);
      apiQs.set("region", next.region);
      apiQs.set("page", "1");
      if (options.includeMeta) {
        apiQs.set("includeMeta", "1");
      }

      const res = await fetch(`/api/discover/browse?${apiQs.toString()}`);
      const data = await res.json();
      if (reqId !== reqCounterRef.current) return;

      if (!res.ok) {
        setError(data.error || "Unable to load titles.");
        setResults([]);
        setNextPage(null);
        setTotalResults(0);
        return;
      }

      setResults(data.results || []);
      setNextPage(data.nextPage ?? null);
      setTotalResults(data.totalResults || 0);
      if (data.genres) setGenres(data.genres);
      if (data.providers) setProviders(data.providers);
    } catch {
      if (reqId === reqCounterRef.current) {
        setError("Network error while loading browse catalog.");
      }
    } finally {
      if (reqId === reqCounterRef.current) {
        setLoading(false);
      }
    }
  }

  async function handleLoadMore() {
    if (!nextPage || loadingMore || loading) return;

    const reqId = ++reqCounterRef.current;
    setLoadingMore(true);
    setError(null);

    try {
      const apiQs = new URLSearchParams(buildQueryString(filters));
      apiQs.set("type", filters.type);
      apiQs.set("region", filters.region);
      apiQs.set("page", String(nextPage));

      const res = await fetch(`/api/discover/browse?${apiQs.toString()}`);
      const data = await res.json();
      if (reqId !== reqCounterRef.current) return;

      if (!res.ok) {
        setError(data.error || "Unable to load more titles.");
        return;
      }

      setResults((prev) => {
        const seen = new Set(prev.map((i) => `${i.mediaType}:${i.id}`));
        const unique = ((data.results || []) as MediaSummary[]).filter(
          (i) => !seen.has(`${i.mediaType}:${i.id}`)
        );
        return [...prev, ...unique];
      });
      setNextPage(data.nextPage ?? null);
      setTotalResults(data.totalResults || totalResults);
    } catch {
      if (reqId === reqCounterRef.current) {
        setError("Network error while loading more titles.");
      }
    } finally {
      if (reqId === reqCounterRef.current) {
        setLoadingMore(false);
      }
    }
  }

  function handleTypeChange(nextType: BrowseMediaType) {
    if (nextType === filters.type) return;
    const prevBase = filters.type === "movie" ? "movie" : "tv";
    const nextBase = nextType === "movie" ? "movie" : "tv";
    const baseChanged = prevBase !== nextBase;

    const nextPreset: BrowsePreset =
      nextType === "anime"
        ? "discover"
        : nextType === "tv" &&
          (filters.preset === "now_playing" || filters.preset === "upcoming")
        ? "on_the_air"
        : nextType === "movie" && filters.preset === "on_the_air"
        ? "now_playing"
        : filters.preset;

    void applyFilters(
      {
        ...filters,
        type: nextType,
        preset: nextPreset,
        genreIds: baseChanged ? [] : filters.genreIds,
        providerId: baseChanged ? "" : filters.providerId,
        lang: nextType === "anime" ? "" : filters.lang,
      },
      { includeMeta: baseChanged }
    );
  }

  function toggleGenre(genreId: number) {
    const exists = filters.genreIds.includes(genreId);
    const nextGenreIds = exists
      ? filters.genreIds.filter((id) => id !== genreId)
      : [...filters.genreIds, genreId];
    void applyFilters({
      ...filters,
      preset: "discover",
      genreIds: nextGenreIds,
    });
  }

  function resetFilters() {
    void applyFilters({
      type: filters.type,
      preset: "discover",
      genreIds: [],
      sort: "popularity.desc",
      decade: "",
      minRating: "",
      lang: "",
      providerId: "",
      region: filters.region,
      availability: "all",
    });
  }

  const activeCount = countActiveFilters(filters);
  const presetOptions: Array<{ id: BrowsePreset; label: string }> =
    filters.type === "movie"
      ? [
          { id: "discover", label: "Discover" },
          { id: "popular", label: "Popular" },
          { id: "now_playing", label: "Now Playing" },
          { id: "upcoming", label: "Upcoming" },
          { id: "top_rated", label: "Top Rated" },
        ]
      : filters.type === "tv"
      ? [
          { id: "discover", label: "Discover" },
          { id: "popular", label: "Popular" },
          { id: "on_the_air", label: "Airing Now" },
          { id: "top_rated", label: "Top Rated" },
        ]
      : [
          { id: "discover", label: "Popular Anime" },
          { id: "top_rated", label: "Top Rated" },
        ];

  const visibleGenres =
    filters.type === "anime"
      ? genres.filter((g) => g.id !== 16)
      : genres;

  const activeProviderName = providers.find(
    (p) => String(p.id) === filters.providerId
  )?.name;

  return (
    <>
      <div className="page-header" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Browse Catalog</h1>
          <p className="page-subtitle">
            Filter TMDB by genre, release period, rating, language, streaming
            service, and Plex availability.
          </p>
        </div>
      </div>

      {!configured ? (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">TMDB Discovery Not Configured Yet</h2>
              <p className="panel-desc">
                {isAdmin
                  ? "Add a free TMDB API key in Admin Settings → Plex & Metadata to unlock browsing and filters."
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
      ) : (
        <>
          <div className="browse-toolbar">
            <div className="tab-bar" role="tablist" aria-label="Browse media type" style={{ marginBottom: 0 }}>
              {(
                [
                  { id: "movie", label: "Movies" },
                  { id: "tv", label: "TV Shows" },
                  { id: "anime", label: "Anime" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  id={`browse-type-${opt.id}`}
                  aria-selected={filters.type === opt.id}
                  className={`tab-btn ${filters.type === opt.id ? "active" : ""}`}
                  onClick={() => handleTypeChange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="browse-toolbar-right">
              <button
                type="button"
                id="btn-hide-on-plex"
                className={`filter-pill ${
                  filters.availability === "not_on_plex" ? "active" : ""
                }`}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px" }}
                onClick={() =>
                  void applyFilters({
                    ...filters,
                    availability:
                      filters.availability === "not_on_plex"
                        ? "all"
                        : "not_on_plex",
                  })
                }
              >
                <EyeOff size={14} />
                <span>Hide On Plex</span>
              </button>

              <button
                type="button"
                id="btn-toggle-filters"
                className="btn btn-secondary"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((o) => !o)}
              >
                <SlidersHorizontal size={15} />
                <span>Filters</span>
                {activeCount > 0 && (
                  <span className="badge badge-amber" style={{ padding: "1px 7px" }}>
                    {activeCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="browse-preset-bar" role="group" aria-label="Browse presets">
            {presetOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`filter-pill ${filters.preset === opt.id ? "active" : ""}`}
                onClick={() => {
                  const nextSort: BrowseSortBy =
                    filters.type === "anime" && opt.id === "top_rated"
                      ? "vote_average.desc"
                      : filters.type === "anime"
                      ? "popularity.desc"
                      : filters.sort;
                  void applyFilters({
                    ...filters,
                    preset: opt.id,
                    sort: nextSort,
                  });
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filtersOpen && (
            <section className="browse-filters-panel" aria-label="Catalog filters">
              <div className="browse-filter-grid">
                <div className="field">
                  <label htmlFor="browse-sort">Sort By</label>
                  <select
                    id="browse-sort"
                    className="select"
                    value={filters.sort}
                    onChange={(e) =>
                      void applyFilters({
                        ...filters,
                        preset: "discover",
                        sort: e.target.value as BrowseSortBy,
                      })
                    }
                  >
                    <option value="popularity.desc">Most Popular</option>
                    <option value="vote_average.desc">Highest Rated</option>
                    <option value="release_date.desc">Newest Releases</option>
                    <option value="vote_count.desc">Most Voted</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="browse-decade">Release Period</label>
                  <select
                    id="browse-decade"
                    className="select"
                    value={filters.decade}
                    onChange={(e) =>
                      void applyFilters({
                        ...filters,
                        preset: "discover",
                        decade: e.target.value,
                      })
                    }
                  >
                    {DECADE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="browse-rating">Minimum Rating</label>
                  <select
                    id="browse-rating"
                    className="select"
                    value={filters.minRating}
                    onChange={(e) =>
                      void applyFilters({
                        ...filters,
                        preset: "discover",
                        minRating: e.target.value,
                      })
                    }
                  >
                    {RATING_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {filters.type !== "anime" && (
                  <div className="field">
                    <label htmlFor="browse-lang">Language</label>
                    <select
                      id="browse-lang"
                      className="select"
                      value={filters.lang}
                      onChange={(e) =>
                        void applyFilters({
                          ...filters,
                          preset: "discover",
                          lang: e.target.value,
                        })
                      }
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="browse-provider">Streaming Service</label>
                  <select
                    id="browse-provider"
                    className="select"
                    value={filters.providerId}
                    onChange={(e) =>
                      void applyFilters({
                        ...filters,
                        preset: "discover",
                        providerId: e.target.value,
                      })
                    }
                  >
                    <option value="">All Services</option>
                    {providers.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="browse-region">Region</label>
                  <select
                    id="browse-region"
                    className="select"
                    value={filters.region}
                    onChange={(e) =>
                      void applyFilters(
                        {
                          ...filters,
                          region: e.target.value,
                          providerId: "",
                        },
                        { includeMeta: true }
                      )
                    }
                  >
                    {REGION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="browse-availability">Plex Availability</label>
                  <select
                    id="browse-availability"
                    className="select"
                    value={filters.availability}
                    onChange={(e) =>
                      void applyFilters({
                        ...filters,
                        availability: e.target.value as AvailabilityFilter,
                      })
                    }
                  >
                    {AVAILABILITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {visibleGenres.length > 0 && (
                <div className="genre-chips-block">
                  <span className="genre-chips-label">Genres</span>
                  <div className="genre-chips">
                    <button
                      type="button"
                      className={`filter-pill ${
                        filters.genreIds.length === 0 ? "active" : ""
                      }`}
                      onClick={() =>
                        void applyFilters({ ...filters, genreIds: [] })
                      }
                    >
                      All Genres
                    </button>
                    {visibleGenres.map((genre) => {
                      const active = filters.genreIds.includes(genre.id);
                      return (
                        <button
                          key={genre.id}
                          type="button"
                          className={`filter-pill ${active ? "active" : ""}`}
                          onClick={() => toggleGenre(genre.id)}
                        >
                          {genre.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeCount > 0 && (
                <div
                  style={{
                    marginTop: 16,
                    display: "flex",
                    justifyContent: "flex-end",
                  }}
                >
                  <button
                    type="button"
                    id="btn-reset-filters"
                    className="btn btn-ghost"
                    onClick={resetFilters}
                  >
                    <RotateCcw size={14} />
                    <span>Reset Filters</span>
                  </button>
                </div>
              )}
            </section>
          )}

          {error && (
            <div className="feedback-banner feedback-error" role="alert">
              {error}
            </div>
          )}

          <div className="browse-meta-row">
            <div className="active-filter-chips">
              {filters.genreIds.map((gid) => {
                const name = genres.find((g) => g.id === gid)?.name || `Genre #${gid}`;
                return (
                  <button
                    key={gid}
                    type="button"
                    className="active-chip"
                    onClick={() => toggleGenre(gid)}
                  >
                    <span>{name}</span>
                    <X size={12} />
                  </button>
                );
              })}
              {filters.decade && (
                <button
                  type="button"
                  className="active-chip"
                  onClick={() => void applyFilters({ ...filters, decade: "" })}
                >
                  <span>
                    {DECADE_OPTIONS.find((d) => d.value === filters.decade)?.label ||
                      filters.decade}
                  </span>
                  <X size={12} />
                </button>
              )}
              {filters.minRating && (
                <button
                  type="button"
                  className="active-chip"
                  onClick={() => void applyFilters({ ...filters, minRating: "" })}
                >
                  <span>{filters.minRating}.0+ Rating</span>
                  <X size={12} />
                </button>
              )}
              {activeProviderName && (
                <button
                  type="button"
                  className="active-chip"
                  onClick={() => void applyFilters({ ...filters, providerId: "" })}
                >
                  <span>{activeProviderName}</span>
                  <X size={12} />
                </button>
              )}
              {filters.availability !== "all" && (
                <button
                  type="button"
                  className="active-chip"
                  onClick={() =>
                    void applyFilters({ ...filters, availability: "all" })
                  }
                >
                  <span>
                    {
                      AVAILABILITY_OPTIONS.find(
                        (a) => a.value === filters.availability
                      )?.label
                    }
                  </span>
                  <X size={12} />
                </button>
              )}
            </div>

            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              {loading ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Loader2 size={14} className="spin" /> Updating…
                </span>
              ) : (
                <>
                  Showing {results.length}
                  {totalResults > results.length && filters.availability === "all"
                    ? ` of ${totalResults.toLocaleString()}`
                    : ""}{" "}
                  title{results.length === 1 ? "" : "s"}
                </>
              )}
            </span>
          </div>

          {!loading && results.length === 0 ? (
            <section className="panel">
              <h2 className="panel-title">No matching titles</h2>
              <p className="panel-desc" style={{ marginBottom: 14 }}>
                Try loosening a filter or resetting to see more results.
              </p>
              {activeCount > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={resetFilters}
                >
                  <RotateCcw size={14} />
                  <span>Reset Filters</span>
                </button>
              )}
            </section>
          ) : (
            <div
              className="media-grid"
              style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.15s ease" }}
            >
              {results.map((item) => (
                <MediaCard key={`${item.mediaType}-${item.id}`} item={item} />
              ))}
            </div>
          )}

          {nextPage !== null && (
            <div className="load-more-wrap">
              <button
                type="button"
                id="btn-browse-load-more"
                className="btn btn-secondary"
                disabled={loadingMore || loading}
                onClick={handleLoadMore}
              >
                {loadingMore ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    <span>Loading more…</span>
                  </>
                ) : (
                  <span>Load More Titles</span>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
