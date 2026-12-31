import { describe, expect, it } from "vitest";
import { enrichMediaDetail, enrichMediaSummaries } from "@/lib/availability";
import { upsertPlexUser } from "@/lib/auth/session";
import { createDatabase } from "@/lib/db";
import type { MediaDetail, MediaSummary } from "@/lib/tmdb/client";
import { parsePlexGuids } from "./sync";

describe("Plex GUID parsing and availability enrichment", () => {
  it("parses tmdb, tvdb, and imdb GUIDs from Plex metadata", () => {
    const parsed = parsePlexGuids([
      { id: "imdb://tt0133093" },
      { id: "tmdb://603" },
      { id: "tvdb://153021" },
    ]);

    expect(parsed).toEqual({
      tmdbId: "603",
      tvdbId: "153021",
      imdbId: "tt0133093",
    });
  });

  it("enriches search summaries with Available, Pending, and Processing badges", () => {
    const db = createDatabase(":memory:");
    const user = upsertPlexUser(
      { plexId: "1", username: "owner", email: null, avatarUrl: null },
      db
    );

    db.prepare(
      `INSERT INTO plex_library_items (media_type, tmdb_id, plex_rating_key, title, year)
       VALUES ('movie', '603', 'rk-603', 'The Matrix', 1999)`
    ).run();

    db.prepare(
      `INSERT INTO media_requests (user_id, media_type, external_id, title, status)
       VALUES (?, 'movie', '157336', 'Interstellar', 'pending'),
              (?, 'tv', '1399', 'Game of Thrones', 'processing')`
    ).run(user.id, user.id);

    const summaries: MediaSummary[] = [
      {
        id: 603,
        mediaType: "movie",
        title: "The Matrix",
        overview: "",
        year: 1999,
        releaseDate: "1999-03-31",
        posterUrl: null,
        backdropUrl: null,
        voteAverage: 8.2,
        availability: { status: "none", availableSeasons: [] },
      },
      {
        id: 157336,
        mediaType: "movie",
        title: "Interstellar",
        overview: "",
        year: 2014,
        releaseDate: "2014-11-05",
        posterUrl: null,
        backdropUrl: null,
        voteAverage: 8.4,
        availability: { status: "none", availableSeasons: [] },
      },
      {
        id: 1399,
        mediaType: "tv",
        title: "Game of Thrones",
        overview: "",
        year: 2011,
        releaseDate: "2011-04-17",
        posterUrl: null,
        backdropUrl: null,
        voteAverage: 8.4,
        availability: { status: "none", availableSeasons: [] },
      },
    ];

    const enriched = enrichMediaSummaries(summaries, db);
    expect(enriched[0].availability.status).toBe("available");
    expect(enriched[1].availability.status).toBe("pending");
    expect(enriched[2].availability.status).toBe("processing");
  });

  it("marks TV detail as partially_available when only some seasons are on Plex", () => {
    const db = createDatabase(":memory:");
    db.prepare(
      `INSERT INTO plex_library_items (media_type, tmdb_id, tvdb_id, plex_rating_key, title, seasons_available_json)
       VALUES ('tv', '94997', '371572', 'rk-hotd', 'House of the Dragon', '[1]')`
    ).run();

    const detail: MediaDetail = {
      id: 94997,
      mediaType: "tv",
      title: "House of the Dragon",
      overview: "",
      tagline: null,
      statusText: "Returning Series",
      year: 2022,
      releaseDate: "2022-08-21",
      runtimeMinutes: 60,
      originalLanguage: "en",
      isAnime: false,
      posterUrl: null,
      backdropUrl: null,
      voteAverage: 8.4,
      genres: ["Drama"],
      trailerUrl: null,
      imdbId: null,
      tvdbId: "371572",
      numberOfSeasons: 2,
      seasons: [
        {
          seasonNumber: 1,
          name: "Season 1",
          episodeCount: 10,
          airDate: "2022-08-21",
          posterUrl: null,
          availableOnPlex: false,
        },
        {
          seasonNumber: 2,
          name: "Season 2",
          episodeCount: 8,
          airDate: "2024-06-16",
          posterUrl: null,
          availableOnPlex: false,
        },
      ],
      cast: [],
      availability: { status: "none", availableSeasons: [] },
    };

    const enriched = enrichMediaDetail(detail, db);
    expect(enriched.availability.status).toBe("partially_available");
    expect(enriched.seasons[0].availableOnPlex).toBe(true);
    expect(enriched.seasons[1].availableOnPlex).toBe(false);
  });
});
