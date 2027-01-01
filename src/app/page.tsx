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

function getParam(
  sp: Record<string, string | string[] | undefined>,
  key: string
): string | undefined {
  const val = sp[key];
  return Array.isArray(val) ? val[0] : val;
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
  let trending: MediaSummary[] = [];
  let nowPlaying: MediaSummary[] = [];
  let upcomingMovies: MediaSummary[] = [];
  let popularMovies: MediaSummary[] = [];
  let topRatedMovies: MediaSummary[] = [];
  let popularTv: MediaSummary[] = [];
  let onTheAirTv: MediaSummary[] = [];
  let popularAnime: MediaSummary[] = [];
  let initialSearchResults: MediaSummary[] | null = null;
  let initialSearchPage = 1;
  let initialSearchTotalPages = 0;
  let initialSearchTotalResults = 0;
  let initialError: string | null = null;

  if (hasTmdb) {
    const loadFeeds = async () => {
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
        trending = enrichMediaSummaries(rawTrending);
        nowPlaying = enrichMediaSummaries(rawNowPlaying);
        upcomingMovies = enrichMediaSummaries(rawUpcoming);
        popularMovies = enrichMediaSummaries(rawMovies);
        topRatedMovies = enrichMediaSummaries(rawTopMovies);
        popularTv = enrichMediaSummaries(rawTv);
        onTheAirTv = enrichMediaSummaries(rawOnTheAir);
        popularAnime = enrichMediaSummaries(rawAnimeRes.results.slice(0, 18));
      } catch (error) {
        console.error("Failed to fetch initial discovery feeds:", error);
        initialError =
          "Unable to reach TMDB right now. Check your TMDB API key in Admin Settings.";
      }
    };

    const loadSearch = async () => {
      if (trimmedQuery.length < 2) return;
      try {
        const pageResponses = await Promise.all(
          Array.from({ length: requestedPages }, (_, idx) =>
            searchTmdbPaginated(trimmedQuery, initialFilter, idx + 1)
          )
        );
        const first = pageResponses[0];
        if (!first) return;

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

        initialSearchResults = enrichMediaSummaries(combined);
        initialSearchPage =
          first.totalPages > 0
            ? Math.min(lastLoadedPage, first.totalPages)
            : 1;
        initialSearchTotalPages = first.totalPages;
        initialSearchTotalResults = first.totalResults;
      } catch (error) {
        console.error("Failed to restore TMDB search results:", error);
        initialError = "TMDB search failed. Please verify your API key.";
      }
    };

    await Promise.all([loadFeeds(), loadSearch()]);
  }

  return (
    <>
      <AppHeader user={user} />
      <main className="page-shell">
        <DiscoverView
          key={`${trimmedQuery}|${initialFilter}|${initialSearchPage}`}
          isAdmin={user.role === "admin"}
          isAutoApproved={user.effective_approval_mode === "auto"}
          initialConfigured={hasTmdb}
          initialQuery={initialQuery}
          initialFilter={initialFilter}
          initialSearchResults={initialSearchResults}
          initialSearchPage={initialSearchPage}
          initialSearchTotalPages={initialSearchTotalPages}
          initialSearchTotalResults={initialSearchTotalResults}
          initialTrending={trending}
          initialNowPlaying={nowPlaying}
          initialUpcomingMovies={upcomingMovies}
          initialPopularMovies={popularMovies}
          initialTopRatedMovies={topRatedMovies}
          initialPopularTv={popularTv}
          initialOnTheAirTv={onTheAirTv}
          initialPopularAnime={popularAnime}
          initialError={initialError}
        />
      </main>
    </>
  );
}
