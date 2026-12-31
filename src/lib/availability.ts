import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import type {
  AvailabilityFilter,
  AvailabilityInfo,
  DiscoverMediaType,
  MediaDetail,
  MediaSummary,
} from "@/lib/tmdb/client";

interface PlexItemRow {
  media_type: string;
  tmdb_id: string | null;
  tvdb_id: string | null;
  imdb_id: string | null;
  seasons_available_json: string | null;
}

interface RequestRow {
  id: number;
  media_type: string;
  external_id: string;
  status: string;
}

function parseSeasonsJson(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((n): n is number => typeof n === "number")
      : [];
  } catch {
    return [];
  }
}

export function computeAvailability(params: {
  mediaType: DiscoverMediaType;
  plexMatch?: PlexItemRow;
  requestMatch?: RequestRow;
  totalSeasons?: number | null;
}): AvailabilityInfo {
  const { mediaType, plexMatch, requestMatch, totalSeasons } = params;

  if (plexMatch) {
    if (mediaType === "movie") {
      return { status: "available", availableSeasons: [] };
    }

    const availableSeasons = parseSeasonsJson(plexMatch.seasons_available_json);
    if (
      typeof totalSeasons === "number" &&
      totalSeasons > 0 &&
      availableSeasons.length > 0 &&
      availableSeasons.length < totalSeasons
    ) {
      return {
        status: "partially_available",
        availableSeasons,
        requestId: requestMatch?.id,
      };
    }

    return {
      status: "available",
      availableSeasons,
      requestId: requestMatch?.id,
    };
  }

  if (requestMatch) {
    if (requestMatch.status === "available") {
      return { status: "available", availableSeasons: [], requestId: requestMatch.id };
    }
    if (requestMatch.status === "approved" || requestMatch.status === "processing") {
      return {
        status: "processing",
        availableSeasons: [],
        requestId: requestMatch.id,
      };
    }
    if (requestMatch.status === "pending") {
      return {
        status: "pending",
        availableSeasons: [],
        requestId: requestMatch.id,
      };
    }
  }

  return { status: "none", availableSeasons: [] };
}

/**
 * Batch-enriches a list of TMDB media summaries with Plex library availability
 * and active request status in two SQLite queries (no N+1).
 */
export function enrichMediaSummaries(
  items: MediaSummary[],
  db: Database.Database = getDb()
): MediaSummary[] {
  if (items.length === 0) return items;

  const ids = Array.from(new Set(items.map((item) => String(item.id))));
  const placeholders = ids.map(() => "?").join(", ");

  const plexRows = db
    .prepare(
      `SELECT media_type, tmdb_id, tvdb_id, imdb_id, seasons_available_json
       FROM plex_library_items
       WHERE tmdb_id IN (${placeholders})`
    )
    .all(...ids) as PlexItemRow[];

  const plexMap = new Map<string, PlexItemRow>();
  for (const row of plexRows) {
    if (row.tmdb_id) {
      plexMap.set(`${row.media_type}:${row.tmdb_id}`, row);
    }
  }

  const reqRows = db
    .prepare(
      `SELECT id, media_type, external_id, status
       FROM media_requests
       WHERE external_id IN (${placeholders})
         AND status IN ('pending', 'approved', 'processing', 'available')
       ORDER BY created_at DESC`
    )
    .all(...ids) as RequestRow[];

  const reqMap = new Map<string, RequestRow>();
  for (const row of reqRows) {
    const key = `${row.media_type}:${row.external_id}`;
    if (!reqMap.has(key)) {
      reqMap.set(key, row);
    }
  }

  return items.map((item) => {
    const key = `${item.mediaType}:${item.id}`;
    return {
      ...item,
      availability: computeAvailability({
        mediaType: item.mediaType,
        plexMatch: plexMap.get(key),
        requestMatch: reqMap.get(key),
      }),
    };
  });
}

/**
 * Enriches a full Movie or TV MediaDetail object with Plex library matches
 * (by TMDB, TVDB, or IMDB ID), per-season Plex availability, and request state.
 */
export function enrichMediaDetail(
  detail: MediaDetail,
  db: Database.Database = getDb()
): MediaDetail {
  const plexMatch = db
    .prepare(
      `SELECT media_type, tmdb_id, tvdb_id, imdb_id, seasons_available_json
       FROM plex_library_items
       WHERE media_type = ?
         AND (
           tmdb_id = ?
           OR (? IS NOT NULL AND tvdb_id = ?)
           OR (? IS NOT NULL AND imdb_id = ?)
         )
       LIMIT 1`
    )
    .get(
      detail.mediaType,
      String(detail.id),
      detail.tvdbId,
      detail.tvdbId,
      detail.imdbId,
      detail.imdbId
    ) as PlexItemRow | undefined;

  const requestMatch = db
    .prepare(
      `SELECT id, media_type, external_id, status
       FROM media_requests
       WHERE media_type = ? AND external_id = ?
         AND status IN ('pending', 'approved', 'processing', 'available')
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .get(detail.mediaType, String(detail.id)) as RequestRow | undefined;

  const availability = computeAvailability({
    mediaType: detail.mediaType,
    plexMatch,
    requestMatch,
    totalSeasons: detail.seasons.length || detail.numberOfSeasons,
  });

  const availableSet = new Set(availability.availableSeasons);
  const seasons = detail.seasons.map((season) => ({
    ...season,
    availableOnPlex: availableSet.has(season.seasonNumber),
  }));

  const recommendations =
    detail.recommendations && detail.recommendations.length > 0
      ? enrichMediaSummaries(detail.recommendations, db)
      : detail.recommendations;

  return {
    ...detail,
    availability,
    seasons,
    recommendations,
  };
}

export function filterByAvailability(
  items: MediaSummary[],
  filter: AvailabilityFilter
): MediaSummary[] {
  if (filter === "all") return items;
  if (filter === "not_on_plex") {
    return items.filter((item) => item.availability.status !== "available");
  }
  if (filter === "on_plex") {
    return items.filter(
      (item) =>
        item.availability.status === "available" ||
        item.availability.status === "partially_available"
    );
  }
  if (filter === "requested") {
    return items.filter(
      (item) =>
        item.availability.status === "pending" ||
        item.availability.status === "processing"
    );
  }
  return items;
}
