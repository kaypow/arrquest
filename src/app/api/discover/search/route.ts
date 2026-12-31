import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries } from "@/lib/availability";
import { getTmdbApiKey, searchTmdbPaginated } from "@/lib/tmdb/client";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  if (!getTmdbApiKey()) {
    return NextResponse.json(
      { configured: false, results: [], page: 1, totalPages: 0, totalResults: 0, error: "TMDB API key is not configured." },
      { status: 200 }
    );
  }

  const query = req.nextUrl.searchParams.get("q")?.trim() || "";
  const rawType = req.nextUrl.searchParams.get("type") || "all";
  const type =
    rawType === "movie" || rawType === "tv" ? rawType : "all";
  const rawPage = Number(req.nextUrl.searchParams.get("page") || "1");
  const page =
    Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, 500) : 1;

  if (query.length < 2) {
    return NextResponse.json({
      configured: true,
      results: [],
      page: 1,
      totalPages: 0,
      totalResults: 0,
    });
  }

  try {
    const res = await searchTmdbPaginated(query, type, page);
    return NextResponse.json({
      configured: true,
      results: enrichMediaSummaries(res.results),
      page: res.page,
      totalPages: res.totalPages,
      totalResults: res.totalResults,
    });
  } catch (error) {
    console.error("TMDB search failed:", error);
    return NextResponse.json(
      { error: "TMDB search failed. Please verify your API key." },
      { status: 502 }
    );
  }
}
