import crypto from "node:crypto";
import Database from "better-sqlite3";
import { getDbPath } from "../config";
import { runMigrations } from "./migrations";

declare global {
  var __arrquestDb: Database.Database | undefined;
}

export function createDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  runMigrations(db);
  return db;
}

export function getDb(): Database.Database {
  if (!globalThis.__arrquestDb) {
    globalThis.__arrquestDb = createDatabase(getDbPath());
  }
  return globalThis.__arrquestDb;
}

export function getSetting(
  key: string,
  db: Database.Database = getDb()
): string | null {
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(
  key: string,
  value: string,
  db: Database.Database = getDb()
): void {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}

/**
 * Ensures a stable Plex X-Plex-Client-Identifier UUID is stored in app_settings.
 */
export function getOrCreateClientIdentifier(
  db: Database.Database = getDb()
): string {
  const existing = getSetting("plex_client_identifier", db);
  if (existing) return existing;
  const generated = `arrquest-${crypto.randomUUID()}`;
  setSetting("plex_client_identifier", generated, db);
  return generated;
}
