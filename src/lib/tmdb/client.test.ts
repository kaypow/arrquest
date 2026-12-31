import { afterEach, describe, expect, it, vi } from "vitest";
import { filterByAvailability } from "@/lib/availability";
import {
  buildDiscoverQuery,
  getMediaDetails,
  type MediaSummary,
} from "./client";

describe("TMDB browse query builder and availability filtering", () => {
  const originalTmdbKey = process.env.TMDB_API_KEY;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalTmdbKey === undefined) {
      delete process.env.TMDB_API_KEY;
    } else {
      process.env.TMDB_API_KEY = originalTmdbKey;
    }
  });

  it("uses dedicated list endpoint for movie popular preset with no custom filters", () => {
    const built = buildDiscoverQuery({
      mediaType: "movie",
      preset: "popular",
      page: 2,
    });
    expect(built.endpoint).toBe("/movie/popular");
    expect(built.query).toEqual({ page: 2 });
    expect(built.resolvedType).toBe("movie");
  });

  it("forces /discover/tv with Animation genre 16 and Japanese language for anime mode", () => {
    const built = buildDiscoverQuery({
      mediaType: "anime",
      genreIds: [28],
      page: 1,
    });
    expect(built.endpoint).toBe("/discover/tv");
    expect(built.resolvedType).toBe("tv");
    expect(built.query.with_original_language).toBe("ja");
    expect(built.query.with_genres).toBe("28,16");
  });

  it("adds vote_count.gte floor when sorting by highest rated", () => {
    const movieBuilt = buildDiscoverQuery({
      mediaType: "movie",
      sortBy: "vote_average.desc",
    });
    expect(movieBuilt.endpoint).toBe("/discover/movie");
    expect(movieBuilt.query.sort_by).toBe("vote_average.desc");
    expect(movieBuilt.query["vote_count.gte"]).toBe(200);

    const tvBuilt = buildDiscoverQuery({
      mediaType: "tv",
      sortBy: "vote_average.desc",
    });
    expect(tvBuilt.query["vote_count.gte"]).toBe(100);
  });

  it("caps newest releases to todayIso when no decade upper bound is given", () => {
    const built = buildDiscoverQuery(
      {
        mediaType: "movie",
        sortBy: "release_date.desc",
      },
      "2026-12-31"
    );
    expect(built.query.sort_by).toBe("primary_release_date.desc");
    expect(built.query["primary_release_date.lte"]).toBe("2026-12-31");
  });

  it("maps decade and exact year release filters to date bounds", () => {
    const d2010s = buildDiscoverQuery({ mediaType: "movie", decade: "2010s" });
    expect(d2010s.query["primary_release_date.gte"]).toBe("2010-01-01");
    expect(d2010s.query["primary_release_date.lte"]).toBe("2019-12-31");

    const y2025 = buildDiscoverQuery({ mediaType: "tv", decade: "2025" });
    expect(y2025.query["first_air_date.gte"]).toBe("2025-01-01");
    expect(y2025.query["first_air_date.lte"]).toBe("2025-12-31");

    const classic = buildDiscoverQuery({ mediaType: "movie", decade: "classic" });
    expect(classic.query["primary_release_date.lte"]).toBe("1989-12-31");
    expect(classic.query["primary_release_date.gte"]).toBeUndefined();
  });

  it("applies watch provider and watch region", () => {
    const built = buildDiscoverQuery({
      mediaType: "movie",
      watchProviderId: 8,
      watchRegion: "CA",
    });
    expect(built.query.with_watch_providers).toBe(8);
    expect(built.query.watch_region).toBe("CA");
  });

  it("filters summaries by Plex availability status", () => {
    const makeItem = (
      id: number,
      status: MediaSummary["availability"]["status"]
    ): MediaSummary => ({
      id,
      mediaType: "movie",
      title: `Title ${id}`,
      overview: "",
      year: 2024,
      releaseDate: "2024-01-01",
      posterUrl: null,
      backdropUrl: null,
      voteAverage: 7.5,
      availability: { status, availableSeasons: [] },
    });

    const items = [
      makeItem(1, "available"),
      makeItem(2, "partially_available"),
      makeItem(3, "pending"),
      makeItem(4, "processing"),
      makeItem(5, "none"),
    ];

    expect(filterByAvailability(items, "all").map((i) => i.id)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(filterByAvailability(items, "not_on_plex").map((i) => i.id)).toEqual([
      2, 3, 4, 5,
    ]);
    expect(filterByAvailability(items, "on_plex").map((i) => i.id)).toEqual([
      1, 2,
    ]);
    expect(filterByAvailability(items, "requested").map((i) => i.id)).toEqual([
      3, 4,
    ]);
  });

  it("populates genreItems and falls back to similar titles when recommendations are empty", async () => {
    process.env.TMDB_API_KEY = "test-tmdb-key";

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: 550,
          title: "Fight Club",
          original_language: "en",
          release_date: "1999-10-15",
          genres: [{ id: 18, name: "Drama" }],
          recommendations: { results: [] },
          similar: {
            results: [
              {
                id: 807,
                title: "Se7en",
                release_date: "1995-09-22",
                vote_average: 8.4,
              },
            ],
          },
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const detail = await getMediaDetails("movie", 550);
    expect(detail.genreItems).toEqual([{ id: 18, name: "Drama" }]);
    expect(detail.recommendations?.length).toBe(1);
    expect(detail.recommendations?.[0].title).toBe("Se7en");
  });
});
