import { AppHeader } from "@/components/AppHeader";
import { DiscoverView } from "@/components/DiscoverView";
import { SignInView } from "@/components/SignInView";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries } from "@/lib/availability";
import { isDevAuthEnabled } from "@/lib/config";
import type { DiscoverSearchFilter } from "@/lib/navigation-history";
import {
  discoverMedia,
  getMovieList,
  getPopular,
  getTmdbApiKey,
  getTrending,
  getTvList,
  searchTmdbPaginated,
  type MediaSummary,
} from "@/lib/tmdb/client";

export const dynamic = "force-dynamic";

interface DiscoveryFeedsResult {
  trending: MediaSummary[];
  nowPlaying: MediaSummary[];
  upcomingMovies: MediaSummary[];
  popularMovies: MediaSummary[];
  topRatedMovies: MediaSummary[];
  popularTv: MediaSummary[];
  onTheAirTv: MediaSummary[];
  popularAnime: MediaSummary[];
  error: string | null;
}

interface InitialSearchResult {
  results: MediaSummary[] | null;
  page: number;
  totalPages: number;
  totalResults: number;
  error: string | null;
}

const EMPTY_FEEDS: DiscoveryFeedsResult = {
  trending: [],
  nowPlaying: [],
  upcomingMovies: [],
  popularMovies: [],
  topRatedMovies: [],
  popularTv: [],
  onTheAirTv: [],
  popularAnime: [],
  error: null,
};

const EMPTY_SEARCH: InitialSearchResult = {
  results: null,
  page: 1,
  totalPages: 0,
  totalResults: 0,
  error: null,
};

function getParam(
  sp: Record<string, string | string[] | undefined>,
  key: string
): string | undefined {
  const val = sp[key];
  return Array.isArray(val) ? val[0] : val;
}

async function loadDiscoveryFeeds(): Promise<DiscoveryFeedsResult> {
  try {
    const [
      rawTrending,
      rawNowPlaying,
      rawUpcoming,
      rawMovies,
      rawTopMovies,
      rawTv,
      rawOnTheAir,
      rawAnimeRes,
    ] = await Promise.all([
      getTrending("all", "week"),
      getMovieList("now_playing"),
      getMovieList("upcoming"),
      getPopular("movie"),
      getMovieList("top_rated"),
      getPopular("tv"),
      getTvList("on_the_air"),
      discoverMedia({
        mediaType: "anime",
        sortBy: "popularity.desc",
        page: 1,
      }),
    ]);

    return {
      trending: enrichMediaSummaries(rawTrending),
      nowPlaying: enrichMediaSummaries(rawNowPlaying),
      upcomingMovies: enrichMediaSummaries(rawUpcoming),
      popularMovies: enrichMediaSummaries(rawMovies),
      topRatedMovies: enrichMediaSummaries(rawTopMovies),
      popularTv: enrichMediaSummaries(rawTv),
      onTheAirTv: enrichMediaSummaries(rawOnTheAir),
      popularAnime: enrichMediaSummaries(rawAnimeRes.results.slice(0, 18)),
      error: null,
    };
  } catch (error) {
    console.error("Failed to fetch initial discovery feeds:", error);
    return {
      ...EMPTY_FEEDS,
      error:
        "Unable to reach TMDB right now. Check your TMDB API key in Admin Settings.",
    };
  }
}

async function loadInitialSearch(
  trimmedQuery: string,
  initialFilter: DiscoverSearchFilter,
  requestedPages: number
): Promise<InitialSearchResult> {
  if (trimmedQuery.length < 2) {
    return EMPTY_SEARCH;
  }

  try {
    const pageResponses = await Promise.all(
      Array.from({ length: requestedPages }, (_, idx) =>
        searchTmdbPaginated(trimmedQuery, initialFilter, idx + 1)
      )
    );
    const first = pageResponses[0];
    if (!first) {
      return EMPTY_SEARCH;
    }

    const seen = new Set<string>();
    const combined: MediaSummary[] = [];
    let lastLoadedPage = 1;

    for (const res of pageResponses) {
      if (res.page > first.totalPages && first.totalPages > 0) {
        break;
      }
      if (res.results.length > 0 || res.page === 1) {
        lastLoadedPage = Math.max(lastLoadedPage, res.page);
      }
      for (const item of res.results) {
        const key = `${item.mediaType}:${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(item);
        }
      }
    }

    return {
      results: enrichMediaSummaries(combined),
      page:
        first.totalPages > 0 ? Math.min(lastLoadedPage, first.totalPages) : 1,
      totalPages: first.totalPages,
      totalResults: first.totalResults,
      error: null,
    };
  } catch (error) {
    console.error("Failed to restore TMDB search results:", error);
    return {
      ...EMPTY_SEARCH,
      error: "TMDB search failed. Please verify your API key.",
    };
  }
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();

  if (!user) {
    return <SignInView devAuthEnabled={isDevAuthEnabled()} />;
  }

  const sp = await searchParams;
  const initialQuery = getParam(sp, "q") ?? "";
  const trimmedQuery = initialQuery.trim();
  const rawType = getParam(sp, "type");
  const initialFilter: DiscoverSearchFilter =
    rawType === "movie" || rawType === "tv" ? rawType : "all";
  const rawPages = Number(getParam(sp, "pages") ?? "1");
  const requestedPages =
    Number.isInteger(rawPages) && rawPages >= 1 ? Math.min(rawPages, 5) : 1;

  const hasTmdb = Boolean(getTmdbApiKey());
  const [feeds, initialSearch] = hasTmdb
    ? await Promise.all([
        loadDiscoveryFeeds(),
        loadInitialSearch(trimmedQuery, initialFilter, requestedPages),
      ])
    : [EMPTY_FEEDS, EMPTY_SEARCH];
  const initialError = initialSearch.error ?? feeds.error;

  return (
    <>
      <AppHeader user={user} />
      <main className="page-shell">
        <DiscoverView
          key={`${trimmedQuery}|${initialFilter}|${initialSearch.page}`}
          isAdmin={user.role === "admin"}
          isAutoApproved={user.effective_approval_mode === "auto"}
          initialConfigured={hasTmdb}
          initialQuery={initialQuery}
          initialFilter={initialFilter}
          initialSearchResults={initialSearch.results}
          initialSearchPage={initialSearch.page}
          initialSearchTotalPages={initialSearch.totalPages}
          initialSearchTotalResults={initialSearch.totalResults}
          initialTrending={feeds.trending}
          initialNowPlaying={feeds.nowPlaying}
          initialUpcomingMovies={feeds.upcomingMovies}
          initialPopularMovies={feeds.popularMovies}
          initialTopRatedMovies={feeds.topRatedMovies}
          initialPopularTv={feeds.popularTv}
          initialOnTheAirTv={feeds.onTheAirTv}
          initialPopularAnime={feeds.popularAnime}
          initialError={initialError}
        />
      </main>
    </>
  );
}
