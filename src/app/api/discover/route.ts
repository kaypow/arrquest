import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries } from "@/lib/availability";
import {
  discoverMedia,
  getMovieList,
  getPopular,
  getTmdbApiKey,
  getTrending,
  getTvList,
} from "@/lib/tmdb/client";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  if (!getTmdbApiKey()) {
    return NextResponse.json({
      configured: false,
      trending: [],
      nowPlaying: [],
      upcomingMovies: [],
      popularMovies: [],
      topRatedMovies: [],
      popularTv: [],
      onTheAirTv: [],
      popularAnime: [],
    });
  }

  try {
    const [
      trending,
      nowPlaying,
      upcomingMovies,
      popularMovies,
      topRatedMovies,
      popularTv,
      onTheAirTv,
      popularAnimeRes,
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

    return NextResponse.json({
      configured: true,
      trending: enrichMediaSummaries(trending),
      nowPlaying: enrichMediaSummaries(nowPlaying),
      upcomingMovies: enrichMediaSummaries(upcomingMovies),
      popularMovies: enrichMediaSummaries(popularMovies),
      topRatedMovies: enrichMediaSummaries(topRatedMovies),
      popularTv: enrichMediaSummaries(popularTv),
      onTheAirTv: enrichMediaSummaries(onTheAirTv),
      popularAnime: enrichMediaSummaries(popularAnimeRes.results.slice(0, 18)),
    });
  } catch (error) {
    console.error("Failed to fetch TMDB discovery feeds:", error);
    return NextResponse.json(
      { error: "Unable to load discovery feeds from TMDB." },
      { status: 502 }
    );
  }
}
