import { describe, expect, it } from "vitest";
import { upsertPlexUser } from "@/lib/auth/session";
import { createDatabase, getSetting } from "@/lib/db";
import {
  getOrCreateVapidKeys,
  normalizeVapidSubject,
  saveNotificationChannel,
  sendTestNotification,
} from "./dispatcher";

describe("web push notification dispatcher", () => {
  it("generates, persists, and reuses VAPID keys", () => {
    const db = createDatabase(":memory:");

    const first = getOrCreateVapidKeys(db);
    expect(first.publicKey).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(first.privateKey).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(getSetting("vapid_public_key", db)).toBe(first.publicKey);
    expect(getSetting("vapid_private_key_enc", db)).toBeTruthy();

    const second = getOrCreateVapidKeys(db);
    expect(second).toEqual(first);
  });

  it("normalizes VAPID contact subjects cleanly", () => {
    expect(normalizeVapidSubject("mailto:user@example.com")).toBe(
      "mailto:user@example.com"
    );
    expect(normalizeVapidSubject("https://arrquest.example.com:5443")).toBe(
      "https://arrquest.example.com:5443"
    );
    expect(normalizeVapidSubject("  user@example.com  ")).toBe(
      "mailto:user@example.com"
    );
    expect(normalizeVapidSubject("   ")).toBe("mailto:admin@arrquest.local");
    expect(normalizeVapidSubject(undefined)).toBe("mailto:admin@arrquest.local");
    expect(normalizeVapidSubject("custom-subject")).toBe("custom-subject");
  });

  it("throws a helpful error when sending a test webpush with no subscriptions", async () => {
    const db = createDatabase(":memory:");
    const admin = upsertPlexUser(
      { plexId: "1", username: "owner", email: "owner@example.com", avatarUrl: null },
      db
    );

    saveNotificationChannel(
      {
        channelType: "webpush",
        isEnabled: true,
        config: { subject: "owner@example.com" },
      },
      db
    );

    await expect(
      sendTestNotification("webpush", admin.id, admin.email, db)
    ).rejects.toThrowError(/No subscribed browsers found/i);
  });
});
