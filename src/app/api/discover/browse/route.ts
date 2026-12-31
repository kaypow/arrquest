import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries, filterByAvailability } from "@/lib/availability";
import {
  discoverMedia,
  getGenres,
  getTmdbApiKey,
  getWatchProviders,
  type AvailabilityFilter,
  type BrowseMediaType,
  type BrowsePreset,
  type BrowseSortBy,
  type MediaSummary,
} from "@/lib/tmdb/client";

const VALID_TYPES = new Set<BrowseMediaType>(["movie", "tv", "anime"]);
const VALID_PRESETS = new Set<BrowsePreset>([
  "discover",
  "popular",
  "top_rated",
  "upcoming",
  "now_playing",
  "on_the_air",
]);
const VALID_SORTS = new Set<BrowseSortBy>([
  "popularity.desc",
  "vote_average.desc",
  "release_date.desc",
  "vote_count.desc",
]);
const VALID_AVAILABILITY = new Set<AvailabilityFilter>([
  "all",
  "not_on_plex",
  "on_plex",
  "requested",
]);
const VALID_REGIONS = new Set(["CA", "US", "GB", "AU"]);

function parsePositiveIntList(raw: string | null): number[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((part) => Number(part.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  if (!getTmdbApiKey()) {
    return NextResponse.json({
      configured: false,
      results: [],
      page: 1,
      totalPages: 0,
      totalResults: 0,
      nextPage: null,
    });
  }

  const sp = req.nextUrl.searchParams;
  const rawType = sp.get("type") as BrowseMediaType | null;
  const mediaType: BrowseMediaType =
    rawType && VALID_TYPES.has(rawType) ? rawType : "movie";

  const rawPreset = sp.get("preset") as BrowsePreset | null;
  const preset: BrowsePreset =
    rawPreset && VALID_PRESETS.has(rawPreset) ? rawPreset : "discover";

  const genreIds = parsePositiveIntList(sp.get("genre"));

  const rawSort = sp.get("sort") as BrowseSortBy | null;
  const sortBy: BrowseSortBy =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "popularity.desc";

  const decade = sp.get("decade")?.trim() || undefined;

  const rawMinRating = Number(sp.get("minRating"));
  const minRating =
    Number.isFinite(rawMinRating) && rawMinRating >= 1 && rawMinRating <= 9
      ? rawMinRating
      : undefined;

  const rawLang = sp.get("lang")?.trim().toLowerCase() || "";
  const language = /^[a-z]{2}$/.test(rawLang) ? rawLang : undefined;

  const rawProvider = Number(sp.get("provider"));
  const watchProviderId =
    Number.isInteger(rawProvider) && rawProvider > 0 ? rawProvider : undefined;

  const rawRegion = sp.get("region")?.trim().toUpperCase() || "CA";
  const watchRegion = VALID_REGIONS.has(rawRegion) ? rawRegion : "CA";

  const rawAvailability = sp.get("availability") as AvailabilityFilter | null;
  const availability: AvailabilityFilter =
    rawAvailability && VALID_AVAILABILITY.has(rawAvailability)
      ? rawAvailability
      : "all";

  const rawPage = Number(sp.get("page") || "1");
  const startPage =
    Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, 500) : 1;

  const includeMeta = sp.get("includeMeta") === "1";
  const resolvedType = mediaType === "movie" ? "movie" : "tv";

  try {
    const browseParams = {
      mediaType,
      preset,
      genreIds,
      sortBy,
      decade,
      minRating,
      language,
      watchProviderId,
      watchRegion,
      page: startPage,
    };

    const [firstPage, genres, providers] = await Promise.all([
      discoverMedia(browseParams),
      includeMeta ? getGenres(resolvedType) : Promise.resolve(undefined),
      includeMeta
        ? getWatchProviders(resolvedType, watchRegion)
        : Promise.resolve(undefined),
    ]);

    const seen = new Set<string>();
    const combined: MediaSummary[] = [];
    const appendUnique = (items: MediaSummary[]) => {
      for (const item of items) {
        const key = `${item.mediaType}:${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(item);
        }
      }
    };

    appendUnique(filterByAvailability(enrichMediaSummaries(firstPage.results), availability));

    let lastFetchedPage = firstPage.page;
    const totalPages = firstPage.totalPages;
    const totalResults = firstPage.totalResults;

    // Smart fill: fetch one additional page when availability filtering narrows results
    if (
      availability !== "all" &&
      combined.length < 12 &&
      lastFetchedPage < totalPages
    ) {
      const nextRes = await discoverMedia({
        ...browseParams,
        page: lastFetchedPage + 1,
      });
      lastFetchedPage = nextRes.page;
      appendUnique(filterByAvailability(enrichMediaSummaries(nextRes.results), availability));
    }

    const nextPage = lastFetchedPage < totalPages ? lastFetchedPage + 1 : null;

    return NextResponse.json({
      configured: true,
      results: combined,
      page: lastFetchedPage,
      totalPages,
      totalResults,
      nextPage,
      ...(includeMeta ? { genres, providers } : {}),
    });
  } catch (error) {
    console.error("Failed to browse TMDB catalog:", error);
    return NextResponse.json(
      { error: "Unable to load browse results from TMDB." },
      { status: 502 }
    );
  }
}
