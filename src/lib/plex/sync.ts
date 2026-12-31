import type Database from "better-sqlite3";
import { decryptSecret } from "@/lib/crypto";
import { getDb, getSetting, setSetting } from "@/lib/db";

export interface ParsedPlexGuids {
  tmdbId: string | null;
  tvdbId: string | null;
  imdbId: string | null;
}

/**
 * Extracts TMDB, TVDB, and IMDB identifiers from Plex Metadata Guid entries
 * (e.g. `tmdb://603`, `tvdb://153021`, `imdb://tt0133093`).
 */
export function parsePlexGuids(
  guids: Array<{ id?: string }> | undefined,
  legacyGuid?: string
): ParsedPlexGuids {
  const result: ParsedPlexGuids = {
    tmdbId: null,
    tvdbId: null,
    imdbId: null,
  };

  const candidates = [
    ...(guids || []).map((g) => g.id || ""),
    legacyGuid || "",
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const tmdbMatch = raw.match(/tmdb:\/\/(\d+)/i) || raw.match(/themoviedb:\/\/(\d+)/i);
    if (tmdbMatch && !result.tmdbId) {
      result.tmdbId = tmdbMatch[1];
    }

    const tvdbMatch = raw.match(/tvdb:\/\/(\d+)/i) || raw.match(/thetvdb:\/\/(\d+)/i);
    if (tvdbMatch && !result.tvdbId) {
      result.tvdbId = tvdbMatch[1];
    }

    const imdbMatch = raw.match(/imdb:\/\/(tt\d+)/i);
    if (imdbMatch && !result.imdbId) {
      result.imdbId = imdbMatch[1];
    }
  }

  return result;
}

interface PlexSection {
  key: string;
  title: string;
  type: string;
}

interface PlexMetadataItem {
  ratingKey: string;
  title: string;
  year?: number;
  guid?: string;
  Guid?: Array<{ id?: string }>;
}

interface PlexSeasonItem {
  index?: number;
  leafCount?: number;
}

async function plexFetchJson<T>(
  baseUrl: string,
  path: string,
  token: string
): Promise<T> {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const separator = path.includes("?") ? "&" : "?";
  const url = `${normalizedBase}${path}${separator}X-Plex-Token=${encodeURIComponent(token)}`;

  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Plex server request failed (${res.status}) for ${path}`);
  }

  return (await res.json()) as T;
}

export interface PlexSyncResult {
  syncedMovies: number;
  syncedShows: number;
  syncedAt: string;
}

export interface PlexSyncStatus {
  lastSyncAt: string | null;
  movieCount: number;
  showCount: number;
}

export function getPlexSyncStatus(
  db: Database.Database = getDb()
): PlexSyncStatus {
  const counts = db
    .prepare(
      `SELECT media_type, COUNT(*) as count
       FROM plex_library_items
       GROUP BY media_type`
    )
    .all() as Array<{ media_type: string; count: number }>;

  let movieCount = 0;
  let showCount = 0;
  for (const row of counts) {
    if (row.media_type === "movie") movieCount = row.count;
    if (row.media_type === "tv") showCount = row.count;
  }

  return {
    lastSyncAt: getSetting("plex_last_sync_at", db),
    movieCount,
    showCount,
  };
}

/**
 * Performs a full Plex library sync for all Movie and TV Show sections,
 * mapping TMDB/TVDB/IMDB GUIDs and available season numbers into SQLite.
 */
export async function syncPlexLibrary(
  db: Database.Database = getDb()
): Promise<PlexSyncResult> {
  const serverUrl = getSetting("plex_server_url", db)?.trim();
  const encryptedToken = getSetting("plex_admin_token_enc", db);

  if (!serverUrl) {
    throw new Error("Plex Server URL is not configured in Admin Settings.");
  }
  if (!encryptedToken) {
    throw new Error(
      "No Plex admin token found. Sign in with your Plex owner account first."
    );
  }

  const token = decryptSecret(encryptedToken);
  const sectionsRes = await plexFetchJson<{
    MediaContainer?: { Directory?: PlexSection[] };
  }>(serverUrl, "/library/sections", token);

  const sections = (sectionsRes.MediaContainer?.Directory || []).filter(
    (s) => s.type === "movie" || s.type === "show"
  );

  const collected: Array<{
    mediaType: "movie" | "tv";
    ratingKey: string;
    title: string;
    year: number | null;
    tmdbId: string | null;
    tvdbId: string | null;
    imdbId: string | null;
    seasonsAvailable: number[] | null;
  }> = [];

  for (const section of sections) {
    const itemsRes = await plexFetchJson<{
      MediaContainer?: { Metadata?: PlexMetadataItem[] };
    }>(serverUrl, `/library/sections/${section.key}/all?includeGuids=1`, token);

    const items = itemsRes.MediaContainer?.Metadata || [];
    const mediaType = section.type === "movie" ? "movie" : "tv";

    for (const item of items) {
      const guids = parsePlexGuids(item.Guid, item.guid);
      let seasonsAvailable: number[] | null = null;

      if (mediaType === "tv") {
        try {
          const seasonsRes = await plexFetchJson<{
            MediaContainer?: { Metadata?: PlexSeasonItem[] };
          }>(serverUrl, `/library/metadata/${item.ratingKey}/children`, token);

          const seasonNums = (seasonsRes.MediaContainer?.Metadata || [])
            .filter(
              (s) =>
                typeof s.index === "number" &&
                s.index > 0 &&
                (s.leafCount === undefined || s.leafCount > 0)
            )
            .map((s) => s.index as number)
            .sort((a, b) => a - b);

          seasonsAvailable = seasonNums;
        } catch {
          seasonsAvailable = [];
        }
      }

      collected.push({
        mediaType,
        ratingKey: String(item.ratingKey),
        title: item.title,
        year: typeof item.year === "number" ? item.year : null,
        tmdbId: guids.tmdbId,
        tvdbId: guids.tvdbId,
        imdbId: guids.imdbId,
        seasonsAvailable,
      });
    }
  }

  const syncedAt = new Date().toISOString();

  const persist = db.transaction(() => {
    const upsert = db.prepare(`
      INSERT INTO plex_library_items (
        media_type, tmdb_id, tvdb_id, imdb_id, plex_rating_key, title, year, seasons_available_json, synced_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(plex_rating_key) DO UPDATE SET
        media_type = excluded.media_type,
        tmdb_id = excluded.tmdb_id,
        tvdb_id = excluded.tvdb_id,
        imdb_id = excluded.imdb_id,
        title = excluded.title,
        year = excluded.year,
        seasons_available_json = excluded.seasons_available_json,
        synced_at = excluded.synced_at
    `);

    for (const row of collected) {
      upsert.run(
        row.mediaType,
        row.tmdbId,
        row.tvdbId,
        row.imdbId,
        row.ratingKey,
        row.title,
        row.year,
        row.seasonsAvailable ? JSON.stringify(row.seasonsAvailable) : null,
        syncedAt
      );
    }

    // Prune items no longer present in Plex
    db.prepare(
      "DELETE FROM plex_library_items WHERE media_type IN ('movie', 'tv') AND synced_at != ?"
    ).run(syncedAt);

    setSetting("plex_last_sync_at", syncedAt, db);
  });

  persist();

  const syncedMovies = collected.filter((c) => c.mediaType === "movie").length;
  const syncedShows = collected.filter((c) => c.mediaType === "tv").length;

  return { syncedMovies, syncedShows, syncedAt };
}
