import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries } from "@/lib/availability";
import { getTmdbApiKey, searchTmdb } from "@/lib/tmdb/client";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  if (!getTmdbApiKey()) {
    return NextResponse.json(
      { configured: false, results: [], error: "TMDB API key is not configured." },
      { status: 200 }
    );
  }

  const query = req.nextUrl.searchParams.get("q")?.trim() || "";
  const rawType = req.nextUrl.searchParams.get("type") || "all";
  const type =
    rawType === "movie" || rawType === "tv" ? rawType : "all";

  if (query.length < 2) {
    return NextResponse.json({ configured: true, results: [] });
  }

  try {
    const rawResults = await searchTmdb(query, type);
    return NextResponse.json({
      configured: true,
      results: enrichMediaSummaries(rawResults),
    });
  } catch (error) {
    console.error("TMDB search failed:", error);
    return NextResponse.json(
      { error: "TMDB search failed. Please verify your API key." },
      { status: 502 }
    );
  }
}
