import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaDetail } from "@/lib/availability";
import { getMediaDetails, type DiscoverMediaType } from "@/lib/tmdb/client";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ type: string; id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { type, id } = await context.params;
  if (type !== "movie" && type !== "tv") {
    return NextResponse.json({ error: "Invalid media type" }, { status: 400 });
  }

  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return NextResponse.json({ error: "Invalid media ID" }, { status: 400 });
  }

  try {
    const detail = await getMediaDetails(type as DiscoverMediaType, tmdbId);
    return NextResponse.json({ detail: enrichMediaDetail(detail) });
  } catch (error) {
    if (error instanceof Error && error.message === "TMDB_NOT_CONFIGURED") {
      return NextResponse.json(
        { error: "TMDB API key is not configured." },
        { status: 503 }
      );
    }
    console.error("Failed to fetch media details:", error);
    return NextResponse.json(
      { error: "Unable to load media details from TMDB." },
      { status: 502 }
    );
  }
}
