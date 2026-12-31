import { AppHeader } from "@/components/AppHeader";
import { DiscoverView } from "@/components/DiscoverView";
import { SignInView } from "@/components/SignInView";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries } from "@/lib/availability";
import { isDevAuthEnabled } from "@/lib/config";
import {
  discoverMedia,
  getMovieList,
  getPopular,
  getTmdbApiKey,
  getTrending,
  getTvList,
  type MediaSummary,
} from "@/lib/tmdb/client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();

  if (!user) {
    return <SignInView devAuthEnabled={isDevAuthEnabled()} />;
  }

  const hasTmdb = Boolean(getTmdbApiKey());
  let trending: MediaSummary[] = [];
  let nowPlaying: MediaSummary[] = [];
  let upcomingMovies: MediaSummary[] = [];
  let popularMovies: MediaSummary[] = [];
  let topRatedMovies: MediaSummary[] = [];
  let popularTv: MediaSummary[] = [];
  let onTheAirTv: MediaSummary[] = [];
  let popularAnime: MediaSummary[] = [];
  let initialError: string | null = null;

  if (hasTmdb) {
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
  }

  return (
    <>
      <AppHeader user={user} />
      <main className="page-shell">
        <DiscoverView
          isAdmin={user.role === "admin"}
          isAutoApproved={user.effective_approval_mode === "auto"}
          initialConfigured={hasTmdb}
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
