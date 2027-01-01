import type Database from "better-sqlite3";
import {
  createAdapterFromConnection,
  type ServiceConnectionRow,
} from "@/lib/adapters/factory";
import type { FulfillmentAdapter, MediaType } from "@/lib/adapters/types";
import type { SessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export type RequestStatus =
  | "pending"
  | "approved"
  | "processing"
  | "available"
  | "declined"
  | "failed";

export interface MediaRequestRecord {
  id: number;
  user_id: number;
  media_type: MediaType;
  external_id: string;
  tvdb_id: string | null;
  is_anime: number;
  title: string;
  year: number | null;
  poster_url: string | null;
  seasons_json: string | null;
  status: RequestStatus;
  target_service_id: number | null;
  decision_note: string | null;
  decided_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface MediaRequestWithUser extends MediaRequestRecord {
  requester_username: string;
  decider_username: string | null;
  service_name: string | null;
  seasons: number[];
}

const VALID_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  pending: ["approved", "declined"],
  approved: ["processing", "available", "failed"],
  processing: ["available", "failed"],
  available: [],
  declined: ["approved"],
  failed: ["approved", "processing"],
};

export function canTransitionStatus(
  from: RequestStatus,
  to: RequestStatus
): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

export class RequestActionError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "RequestActionError";
    this.statusCode = statusCode;
  }
}

export function cancelMediaRequest(
  params: {
    requestId: number;
    userId: number;
    isAdmin: boolean;
  },
  db: Database.Database = getDb()
): MediaRequestWithUser {
  const existing = getRequestById(params.requestId, db);
  if (!existing) {
    throw new RequestActionError("Request not found", 404);
  }

  const isOwner = existing.user_id === params.userId;
  if (!params.isAdmin && (!isOwner || existing.status !== "pending")) {
    throw new RequestActionError(
      "Only pending requests can be canceled by the requester.",
      403
    );
  }

  db.prepare("DELETE FROM media_requests WHERE id = ?").run(params.requestId);
  return existing;
}

function parseSeasons(raw: string | null): number[] {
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

export function getRequestById(
  id: number,
  db: Database.Database = getDb()
): MediaRequestWithUser | null {
  const row = db
    .prepare(
      `SELECT r.*,
              u.username AS requester_username,
              d.username AS decider_username,
              s.name AS service_name
       FROM media_requests r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN users d ON d.id = r.decided_by_user_id
       LEFT JOIN service_connections s ON s.id = r.target_service_id
       WHERE r.id = ?`
    )
    .get(id) as (Omit<MediaRequestWithUser, "seasons">) | undefined;

  if (!row) return null;
  return {
    ...row,
    seasons: parseSeasons(row.seasons_json),
  };
}

export function listMediaRequests(
  options: { userId?: number; status?: RequestStatus } = {},
  db: Database.Database = getDb()
): MediaRequestWithUser[] {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (options.userId !== undefined) {
    clauses.push("r.user_id = ?");
    params.push(options.userId);
  }
  if (options.status !== undefined) {
    clauses.push("r.status = ?");
    params.push(options.status);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT r.*,
              u.username AS requester_username,
              d.username AS decider_username,
              s.name AS service_name
       FROM media_requests r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN users d ON d.id = r.decided_by_user_id
       LEFT JOIN service_connections s ON s.id = r.target_service_id
       ${where}
       ORDER BY r.created_at DESC, r.id DESC`
    )
    .all(...params) as Array<Omit<MediaRequestWithUser, "seasons">>;

  return rows.map((row) => ({
    ...row,
    seasons: parseSeasons(row.seasons_json),
  }));
}

function resolveTargetService(
  mediaType: MediaType,
  serviceId?: number,
  db: Database.Database = getDb()
): ServiceConnectionRow | null {
  if (serviceId) {
    return (
      (db
        .prepare(
          "SELECT * FROM service_connections WHERE id = ? AND is_enabled = 1"
        )
        .get(serviceId) as ServiceConnectionRow | undefined) || null
    );
  }

  return (
    (db
      .prepare(
        `SELECT * FROM service_connections
         WHERE media_type = ? AND is_enabled = 1
         ORDER BY is_default DESC, id ASC
         LIMIT 1`
      )
      .get(mediaType) as ServiceConnectionRow | undefined) || null
  );
}

export async function dispatchRequestToService(
  params: {
    requestId: number;
    serviceId?: number;
    qualityProfileId?: number;
    rootFolderPath?: string;
    adapterFactory?: (conn: ServiceConnectionRow) => FulfillmentAdapter;
  },
  db: Database.Database = getDb()
): Promise<MediaRequestWithUser> {
  const existing = db
    .prepare("SELECT * FROM media_requests WHERE id = ?")
    .get(params.requestId) as MediaRequestRecord | undefined;

  if (!existing) {
    throw new Error("Request not found");
  }

  const service = resolveTargetService(
    existing.media_type,
    params.serviceId ?? existing.target_service_id ?? undefined,
    db
  );

  if (!service) {
    const msg = `No enabled ${existing.media_type} *arr service is configured yet.`;
    db.prepare(
      `UPDATE media_requests
       SET status = 'failed', decision_note = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(msg, existing.id);
    return getRequestById(existing.id, db)!;
  }

  try {
    const factory = params.adapterFactory || createAdapterFromConnection;
    const adapter = factory(service);
    const result = await adapter.submitRequest({
      externalId: existing.external_id,
      tvdbId: existing.tvdb_id,
      title: existing.title,
      seasons: parseSeasons(existing.seasons_json),
      isAnime: Boolean(existing.is_anime),
      qualityProfileId: params.qualityProfileId,
      rootFolderPath: params.rootFolderPath,
    });

    db.prepare(
      `UPDATE media_requests
       SET status = ?, target_service_id = ?, decision_note = COALESCE(?, decision_note), updated_at = datetime('now')
       WHERE id = ?`
    ).run(result.status, service.id, result.message ?? null, existing.id);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to submit request to *arr service";
    db.prepare(
      `UPDATE media_requests
       SET status = 'failed', target_service_id = ?, decision_note = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(service.id, message, existing.id);
  }

  return getRequestById(existing.id, db)!;
}

export async function createMediaRequest(
  params: {
    user: SessionUser;
    mediaType: MediaType;
    externalId: string;
    tvdbId?: string | null;
    isAnime?: boolean;
    title: string;
    year?: number | null;
    posterUrl?: string | null;
    seasons?: number[];
    adapterFactory?: (conn: ServiceConnectionRow) => FulfillmentAdapter;
  },
  db: Database.Database = getDb()
): Promise<MediaRequestWithUser> {
  const normalizedSeasons =
    params.mediaType === "tv" && params.seasons
      ? Array.from(
          new Set(params.seasons.filter((n) => Number.isInteger(n) && n > 0))
        ).sort((a, b) => a - b)
      : [];

  // Prevent duplicate active requests for movies (or identical TV season sets)
  const existingActive = db
    .prepare(
      `SELECT id, seasons_json, status
       FROM media_requests
       WHERE media_type = ? AND external_id = ?
         AND status IN ('pending', 'approved', 'processing')
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .get(params.mediaType, params.externalId) as
    | { id: number; seasons_json: string | null; status: RequestStatus }
    | undefined;

  if (existingActive) {
    if (params.mediaType === "movie") {
      throw new Error("This movie already has an active request.");
    }
    const existingSeasons = parseSeasons(existingActive.seasons_json);
    if (
      normalizedSeasons.length === 0 ||
      normalizedSeasons.every((s) => existingSeasons.includes(s))
    ) {
      throw new Error("Those season(s) already have an active request.");
    }
  }

  const autoApprove = params.user.effective_approval_mode === "auto";
  const initialStatus: RequestStatus = autoApprove ? "approved" : "pending";
  const isAnimeFlag = params.mediaType === "tv" && params.isAnime ? 1 : 0;

  const result = db
    .prepare(
      `INSERT INTO media_requests (
         user_id, media_type, external_id, tvdb_id, is_anime, title, year, poster_url, seasons_json, status, decided_by_user_id
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.user.id,
      params.mediaType,
      params.externalId,
      params.tvdbId ?? null,
      isAnimeFlag,
      params.title,
      params.year ?? null,
      params.posterUrl ?? null,
      normalizedSeasons.length > 0 ? JSON.stringify(normalizedSeasons) : null,
      initialStatus,
      autoApprove ? params.user.id : null
    );

  const requestId = Number(result.lastInsertRowid);

  if (autoApprove) {
    const dispatched = await dispatchRequestToService(
      { requestId, adapterFactory: params.adapterFactory },
      db
    );
    void dispatchNotification(
      {
        event:
          dispatched.status === "available"
            ? "request_available"
            : "request_approved",
        title:
          dispatched.status === "available"
            ? `${dispatched.title} is available on Plex`
            : `Request approved: ${dispatched.title}`,
        message: `${params.user.username}'s request for "${dispatched.title}" was auto-approved.`,
        mediaTitle: dispatched.title,
        targetUserId: params.user.id,
        targetEmail: params.user.email,
        urlPath: `/media/${dispatched.media_type}/${dispatched.external_id}`,
      },
      db
    );
    return dispatched;
  }

  const created = getRequestById(requestId, db)!;
  void dispatchNotification(
    {
      event: "request_pending",
      title: `New request pending: ${created.title}`,
      message: `${params.user.username} requested "${created.title}" (${created.media_type}). Review it in Admin → Approval Queue.`,
      mediaTitle: created.title,
      urlPath: "/admin",
    },
    db
  );
  return created;
}

export async function approveAndFulfillRequest(
  params: {
    requestId: number;
    adminUserId: number;
    serviceId?: number;
    qualityProfileId?: number;
    rootFolderPath?: string;
    isAnime?: boolean;
    note?: string;
    adapterFactory?: (conn: ServiceConnectionRow) => FulfillmentAdapter;
  },
  db: Database.Database = getDb()
): Promise<MediaRequestWithUser> {
  const existing = db
    .prepare("SELECT * FROM media_requests WHERE id = ?")
    .get(params.requestId) as MediaRequestRecord | undefined;

  if (!existing) {
    throw new Error("Request not found");
  }

  if (!canTransitionStatus(existing.status, "approved")) {
    throw new Error(
      `Cannot approve a request with status "${existing.status}".`
    );
  }

  const nextIsAnime =
    params.isAnime !== undefined
      ? params.isAnime
        ? 1
        : 0
      : existing.is_anime;

  db.prepare(
    `UPDATE media_requests
     SET status = 'approved', is_anime = ?, decided_by_user_id = ?, decision_note = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextIsAnime, params.adminUserId, params.note?.trim() || null, existing.id);

  const fulfilled = await dispatchRequestToService(
    {
      requestId: existing.id,
      serviceId: params.serviceId,
      qualityProfileId: params.qualityProfileId,
      rootFolderPath: params.rootFolderPath,
      adapterFactory: params.adapterFactory,
    },
    db
  );

  const requester = db
    .prepare("SELECT email FROM users WHERE id = ?")
    .get(fulfilled.user_id) as { email: string | null } | undefined;

  if (fulfilled.status !== "failed") {
    void dispatchNotification(
      {
        event:
          fulfilled.status === "available"
            ? "request_available"
            : "request_approved",
        title:
          fulfilled.status === "available"
            ? `${fulfilled.title} is now available!`
            : `Request approved: ${fulfilled.title}`,
        message: `Your request for "${fulfilled.title}" has been approved${
          fulfilled.service_name ? ` and sent to ${fulfilled.service_name}` : ""
        }.`,
        mediaTitle: fulfilled.title,
        targetUserId: fulfilled.user_id,
        targetEmail: requester?.email ?? null,
        urlPath: `/media/${fulfilled.media_type}/${fulfilled.external_id}`,
      },
      db
    );
  }

  return fulfilled;
}

export function declineRequest(
  params: {
    requestId: number;
    adminUserId: number;
    note?: string;
  },
  db: Database.Database = getDb()
): MediaRequestWithUser {
  const existing = db
    .prepare("SELECT * FROM media_requests WHERE id = ?")
    .get(params.requestId) as MediaRequestRecord | undefined;

  if (!existing) {
    throw new Error("Request not found");
  }

  if (!canTransitionStatus(existing.status, "declined")) {
    throw new Error(
      `Cannot decline a request with status "${existing.status}".`
    );
  }

  db.prepare(
    `UPDATE media_requests
     SET status = 'declined', decided_by_user_id = ?, decision_note = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(params.adminUserId, params.note?.trim() || null, existing.id);

  const declined = getRequestById(existing.id, db)!;
  const requester = db
    .prepare("SELECT email FROM users WHERE id = ?")
    .get(declined.user_id) as { email: string | null } | undefined;

  void dispatchNotification(
    {
      event: "request_declined",
      title: `Request declined: ${declined.title}`,
      message: declined.decision_note
        ? `Your request for "${declined.title}" was declined: ${declined.decision_note}`
        : `Your request for "${declined.title}" was declined by an administrator.`,
      mediaTitle: declined.title,
      targetUserId: declined.user_id,
      targetEmail: requester?.email ?? null,
      urlPath: "/requests",
    },
    db
  );

  return declined;
}
