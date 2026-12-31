import crypto from "node:crypto";
import type Database from "better-sqlite3";
import { getDb, getSetting, setSetting } from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { parsePlexGuids } from "@/lib/plex/sync";

export function getOrCreateWebhookSecret(
  db: Database.Database = getDb()
): string {
  const existing = getSetting("webhook_secret", db);
  if (existing && existing.length >= 24) return existing;
  const generated = crypto.randomBytes(24).toString("hex");
  setSetting("webhook_secret", generated, db);
  return generated;
}

export function regenerateWebhookSecret(
  db: Database.Database = getDb()
): string {
  const generated = crypto.randomBytes(24).toString("hex");
  setSetting("webhook_secret", generated, db);
  return generated;
}

export function verifyWebhookSecret(
  provided: string | null | undefined,
  db: Database.Database = getDb()
): boolean {
  if (!provided) return false;
  const expected = getOrCreateWebhookSecret(db);
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface MatchedRequest {
  id: number;
  user_id: number;
  title: string;
  media_type: string;
  external_id: string;
  email: string | null;
}

async function markMatchingRequests(params: {
  mediaType: "movie" | "tv";
  tmdbId?: string | null;
  tvdbId?: string | null;
  nextStatus: "processing" | "available";
  note: string;
  db: Database.Database;
}): Promise<number> {
  const { mediaType, tmdbId, tvdbId, nextStatus, note, db } = params;
  if (!tmdbId && !tvdbId) return 0;

  const matches = db
    .prepare(
      `SELECT r.id, r.user_id, r.title, r.media_type, r.external_id, u.email
       FROM media_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.media_type = ?
         AND r.status IN ('approved', 'processing', 'pending')
         AND (
           (? IS NOT NULL AND r.external_id = ?)
           OR (? IS NOT NULL AND r.tvdb_id = ?)
         )`
    )
    .all(mediaType, tmdbId ?? null, tmdbId ?? null, tvdbId ?? null, tvdbId ?? null) as MatchedRequest[];

  if (matches.length === 0) return 0;

  const updateStmt = db.prepare(
    `UPDATE media_requests
     SET status = ?, decision_note = ?, updated_at = datetime('now')
     WHERE id = ?`
  );

  for (const req of matches) {
    updateStmt.run(nextStatus, note, req.id);
    if (nextStatus === "available") {
      await dispatchNotification(
        {
          event: "request_available",
          title: `${req.title} is now available!`,
          message: `Your ${mediaType === "movie" ? "movie" : "TV show"} request "${req.title}" is now ready to watch on Plex.`,
          mediaTitle: req.title,
          targetUserId: req.user_id,
          targetEmail: req.email,
          urlPath: `/media/${req.media_type}/${req.external_id}`,
        },
        db
      );
    }
  }

  return matches.length;
}

export async function handleRadarrWebhook(
  payload: {
    eventType?: string;
    movie?: { tmdbId?: number; title?: string };
  },
  db: Database.Database = getDb()
): Promise<{ eventType: string; updated: number }> {
  const eventType = payload.eventType || "Unknown";
  if (eventType === "Test") {
    return { eventType, updated: 0 };
  }

  const tmdbId = payload.movie?.tmdbId ? String(payload.movie.tmdbId) : null;
  if (!tmdbId) return { eventType, updated: 0 };

  if (eventType === "Download") {
    const updated = await markMatchingRequests({
      mediaType: "movie",
      tmdbId,
      nextStatus: "available",
      note: "Imported by Radarr",
      db,
    });
    return { eventType, updated };
  }

  if (eventType === "Grab") {
    const updated = await markMatchingRequests({
      mediaType: "movie",
      tmdbId,
      nextStatus: "processing",
      note: "Grabbed by Radarr",
      db,
    });
    return { eventType, updated };
  }

  return { eventType, updated: 0 };
}

export async function handleSonarrWebhook(
  payload: {
    eventType?: string;
    series?: { tvdbId?: number; title?: string };
  },
  db: Database.Database = getDb()
): Promise<{ eventType: string; updated: number }> {
  const eventType = payload.eventType || "Unknown";
  if (eventType === "Test") {
    return { eventType, updated: 0 };
  }

  const tvdbId = payload.series?.tvdbId ? String(payload.series.tvdbId) : null;
  if (!tvdbId) return { eventType, updated: 0 };

  if (eventType === "Download") {
    const updated = await markMatchingRequests({
      mediaType: "tv",
      tvdbId,
      nextStatus: "available",
      note: "Imported by Sonarr",
      db,
    });
    return { eventType, updated };
  }

  if (eventType === "Grab") {
    const updated = await markMatchingRequests({
      mediaType: "tv",
      tvdbId,
      nextStatus: "processing",
      note: "Grabbed by Sonarr",
      db,
    });
    return { eventType, updated };
  }

  return { eventType, updated: 0 };
}

export async function handlePlexWebhook(
  payload: {
    event?: string;
    Metadata?: {
      type?: string;
      ratingKey?: string;
      grandparentRatingKey?: string;
      title?: string;
      grandparentTitle?: string;
      year?: number;
      guid?: string;
      Guid?: Array<{ id?: string }>;
    };
  },
  db: Database.Database = getDb()
): Promise<{ event: string; updated: number }> {
  const event = payload.event || "unknown";
  if (event !== "library.new" || !payload.Metadata) {
    return { event, updated: 0 };
  }

  const meta = payload.Metadata;
  const mediaType: "movie" | "tv" | null =
    meta.type === "movie"
      ? "movie"
      : meta.type === "show" || meta.type === "season" || meta.type === "episode"
      ? "tv"
      : null;

  if (!mediaType) return { event, updated: 0 };

  const guids = parsePlexGuids(meta.Guid, meta.guid);
  const ratingKey = String(meta.grandparentRatingKey || meta.ratingKey || "");
  const title = meta.grandparentTitle || meta.title || "Untitled";

  if (ratingKey && (guids.tmdbId || guids.tvdbId || guids.imdbId)) {
    db.prepare(
      `INSERT INTO plex_library_items (
         media_type, tmdb_id, tvdb_id, imdb_id, plex_rating_key, title, year, synced_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(plex_rating_key) DO UPDATE SET
         tmdb_id = COALESCE(excluded.tmdb_id, plex_library_items.tmdb_id),
         tvdb_id = COALESCE(excluded.tvdb_id, plex_library_items.tvdb_id),
         imdb_id = COALESCE(excluded.imdb_id, plex_library_items.imdb_id),
         synced_at = datetime('now')`
    ).run(
      mediaType,
      guids.tmdbId,
      guids.tvdbId,
      guids.imdbId,
      ratingKey,
      title,
      meta.year ?? null
    );
  }

  const updated = await markMatchingRequests({
    mediaType,
    tmdbId: guids.tmdbId,
    tvdbId: guids.tvdbId,
    nextStatus: "available",
    note: "Added to Plex library",
    db,
  });

  return { event, updated };
}
