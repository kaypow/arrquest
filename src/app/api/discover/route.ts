import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries } from "@/lib/availability";
import { getPopular, getTmdbApiKey, getTrending } from "@/lib/tmdb/client";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  if (!getTmdbApiKey()) {
    return NextResponse.json({
      configured: false,
      trending: [],
      popularMovies: [],
      popularTv: [],
    });
  }

  try {
    const [trending, popularMovies, popularTv] = await Promise.all([
      getTrending("all", "week"),
      getPopular("movie"),
      getPopular("tv"),
    ]);

    return NextResponse.json({
      configured: true,
      trending: enrichMediaSummaries(trending),
      popularMovies: enrichMediaSummaries(popularMovies),
      popularTv: enrichMediaSummaries(popularTv),
    });
  } catch (error) {
    console.error("Failed to fetch TMDB discovery feeds:", error);
    return NextResponse.json(
      { error: "Unable to load discovery feeds from TMDB." },
      { status: 502 }
    );
  }
}
