import { ServarrBaseAdapter } from "./servarr";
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
}

export class SonarrAdapter extends ServarrBaseAdapter {
  readonly adapterType = "sonarr" as const;
  readonly mediaType = "tv" as const;

  async submitRequest(input: {
    externalId: string;
    tvdbId?: string | null;
    title: string;
    seasons?: number[];
    qualityProfileId?: number;
    rootFolderPath?: string;
  }): Promise<FulfillmentResult> {
    const requestedSeasons =
      input.seasons && input.seasons.length > 0
        ? new Set(input.seasons.filter((n) => Number.isInteger(n) && n > 0))
        : null;

    // 1. Resolve series metadata via TVDB ID (preferred) or title lookup
    const lookupTerm = input.tvdbId
      ? `tvdb:${input.tvdbId}`
      : input.title;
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

      await this.request<SonarrSeries>(`/series/${existing.id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...existing,
          monitored: true,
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
          ? `Updated Sonarr and searched ${requestedSeasons.size} season(s)`
          : "Updated Sonarr and triggered full series search",
      };
    }

    // 3. Add new series with per-season monitoring
    const { qualityProfileId, rootFolderPath } = await this.resolveDefaults({
      qualityProfileId: input.qualityProfileId,
      rootFolderPath: input.rootFolderPath,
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
        seriesType: lookup.seriesType || "standard",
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
        ? `Added to Sonarr (${requestedSeasons.size} season(s) monitored)`
        : "Added to Sonarr and triggered missing episode search",
    };
  }
}
