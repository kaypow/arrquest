import { ServarrBaseAdapter } from "./servarr";
import type { FulfillmentResult } from "./types";

interface RadarrMovie {
  id?: number;
  title: string;
  tmdbId: number;
  titleSlug?: string;
  year?: number;
  hasFile?: boolean;
  monitored?: boolean;
  images?: unknown[];
}

export class RadarrAdapter extends ServarrBaseAdapter {
  readonly adapterType = "radarr" as const;
  readonly mediaType = "movie" as const;

  async submitRequest(input: {
    externalId: string;
    title: string;
    qualityProfileId?: number;
    rootFolderPath?: string;
  }): Promise<FulfillmentResult> {
    const tmdbId = Number(input.externalId);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      throw new Error(`Invalid TMDB ID for Radarr: ${input.externalId}`);
    }

    // 1. Check if movie already exists in Radarr
    const existingList = await this.request<RadarrMovie[]>(
      `/movie?tmdbId=${tmdbId}`
    );
    const existing = existingList[0];

    if (existing?.id) {
      if (existing.hasFile) {
        return {
          externalServiceId: String(existing.id),
          status: "available",
          message: "Already downloaded in Radarr",
        };
      }

      await this.request("/command", {
        method: "POST",
        body: JSON.stringify({
          name: "MoviesSearch",
          movieIds: [existing.id],
        }),
      });

      return {
        externalServiceId: String(existing.id),
        status: "processing",
        message: "Triggered Radarr search for existing movie",
      };
    }

    // 2. Lookup metadata via Radarr TMDB lookup
    const lookup = await this.request<RadarrMovie>(
      `/movie/lookup/tmdb?tmdbId=${tmdbId}`
    );

    const { qualityProfileId, rootFolderPath } = await this.resolveDefaults({
      qualityProfileId: input.qualityProfileId,
      rootFolderPath: input.rootFolderPath,
    });

    // 3. Add and immediately search
    const created = await this.request<RadarrMovie>("/movie", {
      method: "POST",
      body: JSON.stringify({
        title: lookup.title || input.title,
        tmdbId,
        titleSlug: lookup.titleSlug,
        year: lookup.year,
        images: lookup.images || [],
        qualityProfileId,
        rootFolderPath,
        monitored: true,
        minimumAvailability: "announced",
        addOptions: {
          searchForMovie: true,
        },
      }),
    });

    return {
      externalServiceId: String(created.id ?? tmdbId),
      status: "processing",
      message: "Added to Radarr and search triggered",
    };
  }
}
