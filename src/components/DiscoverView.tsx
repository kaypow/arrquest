"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  LayoutGrid,
  Loader2,
  Search,
  Settings,
  X,
} from "lucide-react";
import {
  buildDiscoverUrl,
  RESET_DISCOVER_EVENT,
  saveLastBrowseUrl,
  type DiscoverSearchFilter,
} from "@/lib/navigation-history";
import type { MediaSummary } from "@/lib/tmdb/client";
import { MediaCard } from "./MediaCard";
import { MediaCarousel } from "./MediaCarousel";

interface DiscoverViewProps {
  isAdmin: boolean;
  isAutoApproved: boolean;
  initialConfigured: boolean;
  initialQuery?: string;
  initialFilter?: DiscoverSearchFilter;
  initialSearchResults?: MediaSummary[] | null;
  initialSearchPage?: number;
  initialSearchTotalPages?: number;
  initialSearchTotalResults?: number;
  initialTrending: MediaSummary[];
  initialNowPlaying: MediaSummary[];
  initialUpcomingMovies: MediaSummary[];
  initialPopularMovies: MediaSummary[];
  initialTopRatedMovies: MediaSummary[];
  initialPopularTv: MediaSummary[];
  initialOnTheAirTv: MediaSummary[];
  initialPopularAnime: MediaSummary[];
  initialError?: string | null;
}

const QUICK_BROWSE_LINKS = [
  { label: "Anime", href: "/browse?type=anime" },
  { label: "Action", href: "/browse?type=movie&genre=28" },
  { label: "Sci-Fi", href: "/browse?type=movie&genre=878" },
  { label: "Comedy", href: "/browse?type=movie&genre=35" },
  { label: "Horror", href: "/browse?type=movie&genre=27" },
  { label: "Thriller", href: "/browse?type=movie&genre=53" },
  { label: "Drama", href: "/browse?type=movie&genre=18" },
  { label: "Documentary", href: "/browse?type=movie&genre=99" },
] as const;

export function DiscoverView({
  isAdmin,
  isAutoApproved,
  initialConfigured,
  initialQuery = "",
  initialFilter = "all",
  initialSearchResults = null,
  initialSearchPage = 1,
  initialSearchTotalPages = 0,
  initialSearchTotalResults = 0,
  initialTrending,
  initialNowPlaying,
  initialUpcomingMovies,
  initialPopularMovies,
  initialTopRatedMovies,
  initialPopularTv,
  initialOnTheAirTv,
  initialPopularAnime,
  initialError = null,
}: DiscoverViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<DiscoverSearchFilter>(initialFilter);
  const [searchResults, setSearchResults] = useState<MediaSummary[] | null>(
    initialSearchResults
  );
  const [searchPage, setSearchPage] = useState(initialSearchPage);
  const [searchTotalPages, setSearchTotalPages] = useState(
    initialSearchTotalPages
  );
  const [searchTotalResults, setSearchTotalResults] = useState(
    initialSearchTotalResults
  );
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(initialError);
  const lastFetchedKeyRef = useRef(
    initialSearchResults !== null
      ? `${initialQuery.trim()}|${initialFilter}`
      : ""
  );

  useEffect(() => {
    const nextUrl = buildDiscoverUrl(query, filter, searchPage);
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
    saveLastBrowseUrl(nextUrl);
  }, [query, filter, searchPage]);

  useEffect(() => {
    function handleReset() {
      lastFetchedKeyRef.current = "";
      setQuery("");
      setFilter("all");
      setSearchResults(null);
      setSearchPage(1);
      setSearchTotalPages(0);
      setSearchTotalResults(0);
      setSearchError(null);
    }

    window.addEventListener(RESET_DISCOVER_EVENT, handleReset);
    return () => {
      window.removeEventListener(RESET_DISCOVER_EVENT, handleReset);
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!initialConfigured || trimmed.length < 2) {
      return;
    }

    const fetchKey = `${trimmed}|${filter}`;
    if (fetchKey === lastFetchedKeyRef.current) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await fetch(
          `/api/discover/search?q=${encodeURIComponent(trimmed)}&type=${filter}&page=1`
        );
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setSearchError(data.error || "Search failed.");
          setSearchResults([]);
          setSearchPage(1);
          setSearchTotalPages(0);
          setSearchTotalResults(0);
        } else {
          lastFetchedKeyRef.current = fetchKey;
          setSearchResults(data.results || []);
          setSearchPage(data.page || 1);
          setSearchTotalPages(data.totalPages || 0);
          setSearchTotalResults(data.totalResults || 0);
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

  async function handleLoadMoreSearch() {
    const trimmed = query.trim();
    if (!trimmed || loadingMore || searchPage >= searchTotalPages) return;

    const nextPage = searchPage + 1;
    setLoadingMore(true);
    setSearchError(null);
    try {
      const res = await fetch(
        `/api/discover/search?q=${encodeURIComponent(trimmed)}&type=${filter}&page=${nextPage}`
      );
      const data = await res.json();
      if (!res.ok) {
        setSearchError(data.error || "Unable to load more search results.");
      } else {
        setSearchResults((prev) => {
          const existing = prev || [];
          const seen = new Set(existing.map((i) => `${i.mediaType}:${i.id}`));
          const appended = ((data.results || []) as MediaSummary[]).filter(
            (i) => !seen.has(`${i.mediaType}:${i.id}`)
          );
          return [...existing, ...appended];
        });
        setSearchPage(data.page || nextPage);
        setSearchTotalPages(data.totalPages || searchTotalPages);
        setSearchTotalResults(data.totalResults || searchTotalResults);
      }
    } catch {
      setSearchError("Network error while loading more results.");
    } finally {
      setLoadingMore(false);
    }
  }

  const isSearchingMode = query.trim().length >= 2;
  const filteredTrending = initialTrending.filter(
    (item) => filter === "all" || item.mediaType === filter
  );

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
              Browse curated collections, filter by genre or streaming service, or
              search TMDB.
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
              setSearchPage(1);
              if (next.trim().length < 2) {
                lastFetchedKeyRef.current = "";
                setSearchResults(null);
                setSearchTotalPages(0);
                setSearchTotalResults(0);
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
                lastFetchedKeyRef.current = "";
                setQuery("");
                setSearchResults(null);
                setSearchPage(1);
                setSearchTotalPages(0);
                setSearchTotalResults(0);
                setSearchError(null);
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {initialConfigured && (
          <>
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
                  onClick={() => {
                    setFilter(opt.id);
                    setSearchPage(1);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="quick-browse-row">
              <span className="quick-browse-label">Quick Browse</span>
              {QUICK_BROWSE_LINKS.map((item) => (
                <Link key={item.label} href={item.href} className="filter-pill">
                  {item.label}
                </Link>
              ))}
              <Link
                href="/browse"
                id="link-open-full-browse"
                className="see-all-link"
                style={{ marginLeft: "auto" }}
              >
                <LayoutGrid size={14} />
                <span>Open Full Filter Catalog</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </>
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
                Showing {searchResults.length}
                {searchTotalResults > searchResults.length
                  ? ` of ${searchTotalResults.toLocaleString()}`
                  : ""}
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
            <>
              <div className="media-grid">
                {(searchResults || []).map((item) => (
                  <MediaCard key={`${item.mediaType}-${item.id}`} item={item} />
                ))}
              </div>

              {searchPage < searchTotalPages && (
                <div className="load-more-wrap">
                  <button
                    type="button"
                    id="btn-search-load-more"
                    className="btn btn-secondary"
                    disabled={loadingMore}
                    onClick={handleLoadMoreSearch}
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 size={15} className="spin" />
                        <span>Loading…</span>
                      </>
                    ) : (
                      <span>Load More Results</span>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {initialConfigured && !isSearchingMode && (
        <>
          <MediaCarousel
            id="trending-heading"
            title="Trending This Week"
            items={filteredTrending}
            seeAllHref={
              filter === "tv"
                ? "/browse?type=tv&preset=popular"
                : "/browse?type=movie&preset=popular"
            }
          />

          {(filter === "all" || filter === "movie") && (
            <MediaCarousel
              id="now-playing-heading"
              title="Now Playing in Theaters"
              items={initialNowPlaying}
              seeAllHref="/browse?type=movie&preset=now_playing"
            />
          )}

          {(filter === "all" || filter === "movie") && (
            <MediaCarousel
              id="popular-movies-heading"
              title="Popular Movies"
              items={initialPopularMovies}
              seeAllHref="/browse?type=movie&preset=popular"
            />
          )}

          {(filter === "all" || filter === "tv") && (
            <MediaCarousel
              id="popular-tv-heading"
              title="Popular TV Shows"
              items={initialPopularTv}
              seeAllHref="/browse?type=tv&preset=popular"
            />
          )}

          {(filter === "all" || filter === "tv") && (
            <MediaCarousel
              id="popular-anime-heading"
              title="Popular Anime"
              items={initialPopularAnime}
              seeAllHref="/browse?type=anime"
            />
          )}

          {(filter === "all" || filter === "tv") && (
            <MediaCarousel
              id="airing-tv-heading"
              title="Airing This Week"
              items={initialOnTheAirTv}
              seeAllHref="/browse?type=tv&preset=on_the_air"
            />
          )}

          {(filter === "all" || filter === "movie") && (
            <MediaCarousel
              id="upcoming-movies-heading"
              title="Upcoming Movies"
              items={initialUpcomingMovies}
              seeAllHref="/browse?type=movie&preset=upcoming"
            />
          )}

          {(filter === "all" || filter === "movie") && (
            <MediaCarousel
              id="top-rated-movies-heading"
              title="Top Rated Movies"
              items={initialTopRatedMovies}
              seeAllHref="/browse?type=movie&preset=top_rated"
            />
          )}
        </>
      )}
    </>
  );
}
