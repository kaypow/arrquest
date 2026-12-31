import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { BrowseView, type BrowseFilterState } from "@/components/BrowseView";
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
  type GenreItem,
  type MediaSummary,
  type WatchProviderItem,
} from "@/lib/tmdb/client";

export const dynamic = "force-dynamic";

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

function getParam(
  sp: Record<string, string | string[] | undefined>,
  key: string
): string | undefined {
  const val = sp[key];
  return Array.isArray(val) ? val[0] : val;
}

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  const sp = await searchParams;
  const rawType = getParam(sp, "type") as BrowseMediaType | undefined;
  const type: BrowseMediaType =
    rawType && VALID_TYPES.has(rawType) ? rawType : "movie";

  const rawPreset = getParam(sp, "preset") as BrowsePreset | undefined;
  const preset: BrowsePreset =
    rawPreset && VALID_PRESETS.has(rawPreset) ? rawPreset : "discover";

  const rawGenre = getParam(sp, "genre") || "";
  const genreIds = Array.from(
    new Set(
      rawGenre
        .split(",")
        .map((p) => Number(p.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );

  const rawSort = getParam(sp, "sort") as BrowseSortBy | undefined;
  const sort: BrowseSortBy =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "popularity.desc";

  const decade = getParam(sp, "decade")?.trim() || "";
  const rawRating = Number(getParam(sp, "minRating"));
  const minRating =
    Number.isFinite(rawRating) && rawRating >= 1 && rawRating <= 9
      ? String(rawRating)
      : "";

  const rawLang = getParam(sp, "lang")?.trim().toLowerCase() || "";
  const lang = /^[a-z]{2}$/.test(rawLang) ? rawLang : "";

  const rawProvider = Number(getParam(sp, "provider"));
  const providerId =
    Number.isInteger(rawProvider) && rawProvider > 0 ? String(rawProvider) : "";

  const rawRegion = getParam(sp, "region")?.trim().toUpperCase() || "CA";
  const region = VALID_REGIONS.has(rawRegion) ? rawRegion : "CA";

  const rawAvail = getParam(sp, "availability") as AvailabilityFilter | undefined;
  const availability: AvailabilityFilter =
    rawAvail && VALID_AVAILABILITY.has(rawAvail) ? rawAvail : "all";

  const initialFilters: BrowseFilterState = {
    type,
    preset,
    genreIds,
    sort,
    decade,
    minRating,
    lang,
    providerId,
    region,
    availability,
  };

  const configured = Boolean(getTmdbApiKey());
  const resolvedType = type === "movie" ? "movie" : "tv";
  let results: MediaSummary[] = [];
  let totalResults = 0;
  let nextPage: number | null = null;
  let genres: GenreItem[] = [];
  let providers: WatchProviderItem[] = [];
  let initialError: string | null = null;

  if (configured) {
    try {
      const browseParams = {
        mediaType: type,
        preset,
        genreIds,
        sortBy: sort,
        decade: decade || undefined,
        minRating: minRating ? Number(minRating) : undefined,
        language: lang || undefined,
        watchProviderId: providerId ? Number(providerId) : undefined,
        watchRegion: region,
        page: 1,
      };

      const [firstPage, loadedGenres, loadedProviders] = await Promise.all([
        discoverMedia(browseParams),
        getGenres(resolvedType),
        getWatchProviders(resolvedType, region),
      ]);

      genres = loadedGenres;
      providers = loadedProviders;
      totalResults = firstPage.totalResults;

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

      appendUnique(
        filterByAvailability(enrichMediaSummaries(firstPage.results), availability)
      );

      let lastPage = firstPage.page;
      if (
        availability !== "all" &&
        combined.length < 12 &&
        lastPage < firstPage.totalPages
      ) {
        const secondPage = await discoverMedia({
          ...browseParams,
          page: lastPage + 1,
        });
        lastPage = secondPage.page;
        appendUnique(
          filterByAvailability(
            enrichMediaSummaries(secondPage.results),
            availability
          )
        );
      }

      results = combined;
      nextPage = lastPage < firstPage.totalPages ? lastPage + 1 : null;
    } catch (error) {
      console.error("Failed to load initial browse catalog:", error);
      initialError =
        "Unable to load browse catalog from TMDB. Please check your API key.";
    }
  }

  return (
    <>
      <AppHeader user={user} />
      <main className="page-shell">
        <BrowseView
          isAdmin={user.role === "admin"}
          configured={configured}
          initialFilters={initialFilters}
          initialResults={results}
          initialTotalResults={totalResults}
          initialNextPage={nextPage}
          initialGenres={genres}
          initialProviders={providers}
          initialError={initialError}
        />
      </main>
    </>
  );
}
