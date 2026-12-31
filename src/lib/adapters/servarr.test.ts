import { afterEach, describe, expect, it, vi } from "vitest";
import { isAnimeTitle } from "@/lib/tmdb/client";
import { RadarrAdapter } from "./radarr";
import { SonarrAdapter } from "./sonarr";

describe("Servarr Radarr & Sonarr v3 adapters", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("submits a new movie to Radarr with default quality profile and root folder", async () => {
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith("/api/v3/movie?tmdbId=603")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (u.endsWith("/api/v3/movie/lookup/tmdb?tmdbId=603")) {
        return new Response(
          JSON.stringify({ title: "The Matrix", tmdbId: 603, year: 1999, titleSlug: "the-matrix" }),
          { status: 200 }
        );
      }
      if (u.endsWith("/api/v3/qualityprofile")) {
        return new Response(JSON.stringify([{ id: 4, name: "HD-1080p" }]), { status: 200 });
      }
      if (u.endsWith("/api/v3/rootfolder")) {
        return new Response(JSON.stringify([{ id: 1, path: "/movies" }]), { status: 200 });
      }
      if (u.endsWith("/api/v3/tag")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (u.endsWith("/api/v3/movie") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        expect(body.qualityProfileId).toBe(4);
        expect(body.rootFolderPath).toBe("/movies");
        expect(body.addOptions.searchForMovie).toBe(true);
        return new Response(JSON.stringify({ id: 42, title: "The Matrix" }), { status: 201 });
      }
      return new Response("Not found", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const radarr = new RadarrAdapter({
      baseUrl: "http://radarr:7878",
      apiKey: "test-key",
    });

    const result = await radarr.submitRequest({
      externalId: "603",
      title: "The Matrix",
    });

    expect(result.status).toBe("processing");
    expect(result.externalServiceId).toBe("42");
  });

  it("monitors only selected seasons when adding a new series to Sonarr", async () => {
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("/api/v3/series/lookup?term=tvdb%3A371572")) {
        return new Response(
          JSON.stringify([
            {
              title: "House of the Dragon",
              tvdbId: 371572,
              seasons: [
                { seasonNumber: 0, monitored: false },
                { seasonNumber: 1, monitored: true },
                { seasonNumber: 2, monitored: true },
              ],
            },
          ]),
          { status: 200 }
        );
      }
      if (u.endsWith("/api/v3/series?tvdbId=371572")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (u.endsWith("/api/v3/series") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        expect(body.seasons).toEqual([
          { seasonNumber: 0, monitored: false },
          { seasonNumber: 1, monitored: false },
          { seasonNumber: 2, monitored: true },
        ]);
        return new Response(JSON.stringify({ id: 99, title: "House of the Dragon" }), { status: 201 });
      }
      return new Response("Not found", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const sonarr = new SonarrAdapter({
      baseUrl: "http://sonarr:8989",
      apiKey: "test-key",
      defaultQualityProfileId: 2,
      defaultRootFolderPath: "/tv",
    });

    const result = await sonarr.submitRequest({
      externalId: "94997",
      tvdbId: "371572",
      title: "House of the Dragon",
      seasons: [2],
    });

    expect(result.status).toBe("processing");
    expect(result.externalServiceId).toBe("99");
  });

  it("detects Japanese Animation TV shows as anime", () => {
    expect(
      isAnimeTitle({
        mediaType: "tv",
        originalLanguage: "ja",
        genres: ["Animation", "Action & Adventure"],
      })
    ).toBe(true);
    expect(
      isAnimeTitle({
        mediaType: "tv",
        originalLanguage: "en",
        genres: ["Animation", "Comedy"],
      })
    ).toBe(false);
    expect(
      isAnimeTitle({
        mediaType: "movie",
        originalLanguage: "ja",
        genres: ["Animation"],
      })
    ).toBe(false);
  });

  it("routes anime requests on a single Sonarr instance with seriesType=anime, anime folder, profile, and tag", async () => {
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("/api/v3/series/lookup?term=tvdb%3A377543")) {
        return new Response(
          JSON.stringify([
            {
              title: "Jujutsu Kaisen",
              tvdbId: 377543,
              seasons: [
                { seasonNumber: 0, monitored: false },
                { seasonNumber: 1, monitored: true },
              ],
            },
          ]),
          { status: 200 }
        );
      }
      if (u.endsWith("/api/v3/series?tvdbId=377543")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (u.endsWith("/api/v3/series") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        expect(body.seriesType).toBe("anime");
        expect(body.qualityProfileId).toBe(7);
        expect(body.rootFolderPath).toBe("/anime");
        expect(body.tags).toEqual([3]);
        return new Response(JSON.stringify({ id: 201, title: "Jujutsu Kaisen" }), { status: 201 });
      }
      return new Response("Not found", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const sonarr = new SonarrAdapter({
      baseUrl: "http://sonarr:8989",
      apiKey: "test-key",
      defaultQualityProfileId: 2,
      defaultRootFolderPath: "/tv",
      animeQualityProfileId: 7,
      animeRootFolderPath: "/anime",
      animeTagIds: [3],
    });

    const result = await sonarr.submitRequest({
      externalId: "95479",
      tvdbId: "377543",
      title: "Jujutsu Kaisen",
      isAnime: true,
    });

    expect(result.status).toBe("processing");
    expect(result.message).toContain("(Anime)");
  });
});
