import { ServarrBaseAdapter, type ServarrConfig } from "./servarr";
import type { FulfillmentResult } from "./types";

interface SonarrSeason {
  seasonNumber: number;
  monitored: boolean;
}

interface SonarrSeries {
  id?: number;
  title: string;
  tvdbId: number;
  titleSlug?: string;
  year?: number;
  seasons?: SonarrSeason[];
  images?: unknown[];
  qualityProfileId?: number;
  rootFolderPath?: string;
  monitored?: boolean;
  seasonFolder?: boolean;
  seriesType?: string;
  tags?: number[];
}

export interface SonarrConfig extends ServarrConfig {
  animeQualityProfileId?: number;
  animeRootFolderPath?: string;
  animeTagIds?: number[];
}

export class SonarrAdapter extends ServarrBaseAdapter {
  readonly adapterType = "sonarr" as const;
  readonly mediaType = "tv" as const;
  private readonly animeQualityProfileId?: number;
  private readonly animeRootFolderPath?: string;
  private readonly animeTagIds: number[];

  constructor(config: SonarrConfig) {
    super(config);
    this.animeQualityProfileId = config.animeQualityProfileId;
    this.animeRootFolderPath = config.animeRootFolderPath;
    this.animeTagIds = config.animeTagIds ?? [];
  }

  async submitRequest(input: {
    externalId: string;
    tvdbId?: string | null;
    title: string;
    seasons?: number[];
    isAnime?: boolean;
    tags?: number[];
    qualityProfileId?: number;
    rootFolderPath?: string;
  }): Promise<FulfillmentResult> {
    const isAnime = Boolean(input.isAnime);
    const requestedSeasons =
      input.seasons && input.seasons.length > 0
        ? new Set(input.seasons.filter((n) => Number.isInteger(n) && n > 0))
        : null;

    // 1. Resolve series metadata via TVDB ID (preferred) or title lookup
    const lookupTerm = input.tvdbId ? `tvdb:${input.tvdbId}` : input.title;
    const lookupResults = await this.request<SonarrSeries[]>(
      `/series/lookup?term=${encodeURIComponent(lookupTerm)}`
    );

    const lookup = lookupResults[0];
    if (!lookup || !lookup.tvdbId) {
      throw new Error(
        `Could not find "${input.title}" in Sonarr lookup (${lookupTerm})`
      );
    }

    // 2. Check if series already exists in Sonarr
    const existingList = await this.request<SonarrSeries[]>(
      `/series?tvdbId=${lookup.tvdbId}`
    );
    const existing = existingList[0];

    if (existing?.id) {
      const updatedSeasons = (existing.seasons || []).map((s) => {
        if (s.seasonNumber <= 0) return s;
        if (!requestedSeasons || requestedSeasons.has(s.seasonNumber)) {
          return { ...s, monitored: true };
        }
        return s;
      });

      const mergedTags = Array.from(
        new Set([
          ...(existing.tags || []),
          ...(isAnime ? this.animeTagIds : []),
          ...(input.tags || []),
        ])
      );

      await this.request<SonarrSeries>(`/series/${existing.id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...existing,
          monitored: true,
          seriesType: isAnime ? "anime" : existing.seriesType || "standard",
          tags: mergedTags,
          seasons: updatedSeasons,
        }),
      });

      if (requestedSeasons && requestedSeasons.size > 0) {
        for (const seasonNumber of requestedSeasons) {
          await this.request("/command", {
            method: "POST",
            body: JSON.stringify({
              name: "SeasonSearch",
              seriesId: existing.id,
              seasonNumber,
            }),
          });
        }
      } else {
        await this.request("/command", {
          method: "POST",
          body: JSON.stringify({
            name: "SeriesSearch",
            seriesId: existing.id,
          }),
        });
      }

      return {
        externalServiceId: String(existing.id),
        status: "processing",
        message: requestedSeasons
          ? `Updated Sonarr${isAnime ? " (Anime)" : ""} and searched ${requestedSeasons.size} season(s)`
          : `Updated Sonarr${isAnime ? " (Anime)" : ""} and triggered full series search`,
      };
    }

    // 3. Add new series with per-season monitoring and optional single-Sonarr anime routing
    const { qualityProfileId, rootFolderPath } = await this.resolveDefaults({
      qualityProfileId:
        input.qualityProfileId ??
        (isAnime ? this.animeQualityProfileId : undefined),
      rootFolderPath:
        input.rootFolderPath ??
        (isAnime ? this.animeRootFolderPath : undefined),
    });

    const seasonsPayload: SonarrSeason[] = (lookup.seasons || []).map((s) => {
      if (s.seasonNumber <= 0) {
        return { seasonNumber: s.seasonNumber, monitored: false };
      }
      return {
        seasonNumber: s.seasonNumber,
        monitored: requestedSeasons
          ? requestedSeasons.has(s.seasonNumber)
          : true,
      };
    });

    const tags = Array.from(
      new Set([...(isAnime ? this.animeTagIds : []), ...(input.tags || [])])
    );

    const created = await this.request<SonarrSeries>("/series", {
      method: "POST",
      body: JSON.stringify({
        title: lookup.title || input.title,
        tvdbId: lookup.tvdbId,
        titleSlug: lookup.titleSlug,
        year: lookup.year,
        images: lookup.images || [],
        seasons: seasonsPayload,
        qualityProfileId,
        rootFolderPath,
        monitored: true,
        seasonFolder: true,
        seriesType: isAnime ? "anime" : lookup.seriesType || "standard",
        tags,
        addOptions: {
          monitor: requestedSeasons ? "none" : "all",
          searchForMissingEpisodes: true,
          searchForCutoffUnmetEpisodes: false,
        },
      }),
    });

    return {
      externalServiceId: String(created.id ?? lookup.tvdbId),
      status: "processing",
      message: requestedSeasons
        ? `Added to Sonarr${isAnime ? " (Anime)" : ""} (${requestedSeasons.size} season(s) monitored)`
        : `Added to Sonarr${isAnime ? " (Anime)" : ""} and triggered missing episode search`,
    };
  }
}
