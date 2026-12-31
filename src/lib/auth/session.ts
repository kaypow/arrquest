import { cookies } from "next/headers";
import type Database from "better-sqlite3";
import { generateSessionToken, hashToken } from "../crypto";
import { getDb, getSetting } from "../db";
import {
  normalizeGlobalApprovalMode,
  resolveEffectiveApprovalMode,
  type EffectiveApprovalMode,
  type UserApprovalOverride,
  type UserRole,
} from "../permissions";

export const SESSION_COOKIE_NAME = "arrquest_session";
const SESSION_TTL_DAYS = 30;

export interface UserRecord {
  id: number;
  plex_id: string;
  username: string;
  email: string | null;
  avatar_url: string | null;
  role: UserRole;
  approval_override: UserApprovalOverride;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface SessionUser extends UserRecord {
  effective_approval_mode: EffectiveApprovalMode;
}

export function upsertPlexUser(
  profile: {
    plexId: string;
    username: string;
    email: string | null;
    avatarUrl: string | null;
  },
  db: Database.Database = getDb()
): UserRecord {
  const existing = db
    .prepare("SELECT * FROM users WHERE plex_id = ?")
    .get(profile.plexId) as UserRecord | undefined;

  if (existing) {
    db.prepare(
      `UPDATE users
       SET username = ?, email = ?, avatar_url = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(profile.username, profile.email, profile.avatarUrl, existing.id);

    return db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(existing.id) as UserRecord;
  }

  // First user to sign in automatically becomes the Admin
  const countRow = db
    .prepare("SELECT COUNT(*) as count FROM users")
    .get() as { count: number };
  const role: UserRole = countRow.count === 0 ? "admin" : "user";

  const result = db
    .prepare(
      `INSERT INTO users (plex_id, username, email, avatar_url, role, approval_override)
       VALUES (?, ?, ?, ?, ?, 'inherit')`
    )
    .run(profile.plexId, profile.username, profile.email, profile.avatarUrl, role);

  return db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(result.lastInsertRowid) as UserRecord;
}

export function createSession(
  userId: number,
  db: Database.Database = getDb()
): { token: string; expiresAt: Date } {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  db.prepare(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES (?, ?, ?)`
  ).run(userId, tokenHash, expiresAt.toISOString());

  return { token, expiresAt };
}

export function getUserBySessionToken(
  token: string,
  db: Database.Database = getDb()
): SessionUser | null {
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (UserRecord & { expires_at: string }) | undefined;

  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  if (!row.is_active) return null;

  const globalMode = normalizeGlobalApprovalMode(getSetting("approval_mode", db));
  const { expires_at: _expiresAt, ...user } = row;
  void _expiresAt;

  return {
    ...user,
    effective_approval_mode: resolveEffectiveApprovalMode({
      role: user.role,
      userOverride: user.approval_override,
      globalMode,
    }),
  };
}

export function revokeSessionToken(
  token: string,
  db: Database.Database = getDb()
): void {
  const tokenHash = hashToken(token);
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return getUserBySessionToken(token);
}

export function buildSessionCookieOptions(
  expiresAt: Date,
  isHttps: boolean,
  allowCrossSiteIframe = false
) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: (isHttps && allowCrossSiteIframe ? "none" : "lax") as "lax" | "none",
    secure: isHttps,
    ...(isHttps && allowCrossSiteIframe ? { partitioned: true } : {}),
    path: "/",
    expires: expiresAt,
  };
}
