import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../crypto";
import { createDatabase, getSetting, setSetting } from "../db";
import {
  createSession,
  getUserBySessionToken,
  revokeSessionToken,
  upsertPlexUser,
} from "./session";

describe("SQLite database, bootstrap admin, and session lifecycle", () => {
  it("bootstraps first Plex user as admin and subsequent users as standard users", () => {
    const db = createDatabase(":memory:");

    expect(getSetting("approval_mode", db)).toBe("manual");

    const first = upsertPlexUser(
      {
        plexId: "1001",
        username: "owner",
        email: "owner@example.com",
        avatarUrl: null,
      },
      db
    );
    expect(first.role).toBe("admin");

    const second = upsertPlexUser(
      {
        plexId: "1002",
        username: "friend",
        email: "friend@example.com",
        avatarUrl: null,
      },
      db
    );
    expect(second.role).toBe("user");
    expect(second.approval_override).toBe("inherit");

    const session = createSession(second.id, db);
    const active = getUserBySessionToken(session.token, db);
    expect(active?.username).toBe("friend");
    expect(active?.effective_approval_mode).toBe("manual");

    // Flip global toggle to auto -> inherited user becomes auto
    setSetting("approval_mode", "auto", db);
    const afterGlobalFlip = getUserBySessionToken(session.token, db);
    expect(afterGlobalFlip?.effective_approval_mode).toBe("auto");

    // Revoke session
    revokeSessionToken(session.token, db);
    expect(getUserBySessionToken(session.token, db)).toBeNull();
  });

  it("encrypts and decrypts service API keys using AES-256-GCM", () => {
    const original = "radarr-secret-api-key-12345";
    const encrypted = encryptSecret(original);
    expect(encrypted).not.toContain(original);
    expect(decryptSecret(encrypted)).toBe(original);
  });
});
