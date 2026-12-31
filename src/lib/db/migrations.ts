import type Database from "better-sqlite3";

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        plex_id TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL,
        email TEXT,
        avatar_url TEXT,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
        approval_override TEXT NOT NULL DEFAULT 'inherit' CHECK (approval_override IN ('inherit', 'auto', 'manual')),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT OR IGNORE INTO app_settings (key, value) VALUES
        ('approval_mode', 'manual'),
        ('plex_server_url', ''),
        ('plex_machine_id', ''),
        ('plex_server_name', '');

      CREATE TABLE IF NOT EXISTS service_connections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        adapter_type TEXT NOT NULL CHECK (adapter_type IN ('sonarr', 'radarr', 'lidarr', 'readarr', 'custom')),
        media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv', 'music', 'book', 'comic')),
        base_url TEXT NOT NULL,
        api_key_enc TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        settings_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS media_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv', 'music', 'book', 'comic')),
        external_id TEXT NOT NULL,
        title TEXT NOT NULL,
        year INTEGER,
        poster_url TEXT,
        seasons_json TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'processing', 'available', 'declined', 'failed')),
        target_service_id INTEGER REFERENCES service_connections(id) ON DELETE SET NULL,
        decision_note TEXT,
        decided_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_media_requests_user_id ON media_requests(user_id);
      CREATE INDEX IF NOT EXISTS idx_media_requests_status ON media_requests(status);
      CREATE INDEX IF NOT EXISTS idx_media_requests_external ON media_requests(media_type, external_id);

      CREATE TABLE IF NOT EXISTS plex_library_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv', 'music', 'book', 'comic')),
        tmdb_id TEXT,
        tvdb_id TEXT,
        imdb_id TEXT,
        plex_rating_key TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        year INTEGER,
        seasons_available_json TEXT,
        synced_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_plex_library_tmdb ON plex_library_items(media_type, tmdb_id);
    `,
  },
  {
    version: 2,
    name: "media_requests_tvdb_id",
    sql: `
      ALTER TABLE media_requests ADD COLUMN tvdb_id TEXT;
    `,
  },
  {
    version: 3,
    name: "notifications_push_and_issues",
    sql: `
      CREATE TABLE IF NOT EXISTS notification_channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_type TEXT NOT NULL UNIQUE CHECK (channel_type IN ('discord', 'telegram', 'email', 'webpush')),
        is_enabled INTEGER NOT NULL DEFAULT 0,
        config_enc TEXT NOT NULL DEFAULT '',
        events_json TEXT NOT NULL DEFAULT '["request_pending","request_approved","request_declined","request_available","issue_reported"]',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

      CREATE TABLE IF NOT EXISTS media_issues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv', 'music', 'book', 'comic')),
        external_id TEXT NOT NULL,
        title TEXT NOT NULL,
        issue_type TEXT NOT NULL CHECK (issue_type IN ('audio', 'video', 'subtitles', 'wrong_media', 'other')),
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
        resolved_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        resolution_note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_media_issues_status ON media_issues(status);
    `,
  },
  {
    version: 4,
    name: "media_requests_is_anime",
    sql: `
      ALTER TABLE media_requests ADD COLUMN is_anime INTEGER NOT NULL DEFAULT 0;
    `,
  },
];

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set<number>(
    (
      db.prepare("SELECT version FROM _migrations").all() as {
        version: number;
      }[]
    ).map((row) => row.version)
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;

    const apply = db.transaction(() => {
      db.exec(migration.sql);
      db.prepare(
        "INSERT INTO _migrations (version, name) VALUES (?, ?)"
      ).run(migration.version, migration.name);
    });
    apply();
  }
}
