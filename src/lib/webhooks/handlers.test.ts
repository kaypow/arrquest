import { afterEach, describe, expect, it, vi } from "vitest";
import { upsertPlexUser } from "@/lib/auth/session";
import { createDatabase } from "@/lib/db";
import { saveNotificationChannel } from "@/lib/notifications/dispatcher";
import {
  getOrCreateWebhookSecret,
  handlePlexWebhook,
  handleRadarrWebhook,
  handleSonarrWebhook,
  verifyWebhookSecret,
} from "./handlers";

describe("inbound webhooks and outbound notifications", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generates and verifies webhook secrets with constant-time comparison", () => {
    const db = createDatabase(":memory:");
    const secret = getOrCreateWebhookSecret(db);
    expect(secret.length).toBeGreaterThanOrEqual(24);
    expect(verifyWebhookSecret(secret, db)).toBe(true);
    expect(verifyWebhookSecret("wrong-secret", db)).toBe(false);
  });

  it("marks movie available on Radarr Download webhook and fires Discord notification", async () => {
    const db = createDatabase(":memory:");
    const user = upsertPlexUser(
      { plexId: "1", username: "friend", email: "f@example.com", avatarUrl: null },
      db
    );

    db.prepare(
      `INSERT INTO media_requests (user_id, media_type, external_id, title, status)
       VALUES (?, 'movie', '603', 'The Matrix', 'processing')`
    ).run(user.id);

    saveNotificationChannel(
      {
        channelType: "discord",
        isEnabled: true,
        config: { webhookUrl: "https://discord.com/api/webhooks/test/123" },
      },
      db
    );

    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await handleRadarrWebhook(
      { eventType: "Download", movie: { tmdbId: 603, title: "The Matrix" } },
      db
    );

    expect(result.updated).toBe(1);
    const row = db
      .prepare("SELECT status FROM media_requests WHERE external_id = '603'")
      .get() as { status: string };
    expect(row.status).toBe("available");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("updates TV request on Sonarr Download and indexes item on Plex library.new", async () => {
    const db = createDatabase(":memory:");
    const user = upsertPlexUser(
      { plexId: "2", username: "owner", email: null, avatarUrl: null },
      db
    );

    db.prepare(
      `INSERT INTO media_requests (user_id, media_type, external_id, tvdb_id, title, status)
       VALUES (?, 'tv', '94997', '371572', 'House of the Dragon', 'processing')`
    ).run(user.id);

    const sonarrRes = await handleSonarrWebhook(
      { eventType: "Download", series: { tvdbId: 371572, title: "House of the Dragon" } },
      db
    );
    expect(sonarrRes.updated).toBe(1);

    const plexRes = await handlePlexWebhook(
      {
        event: "library.new",
        Metadata: {
          type: "movie",
          ratingKey: "rk-999",
          title: "Dune: Part Two",
          year: 2024,
          Guid: [{ id: "tmdb://693134" }],
        },
      },
      db
    );
    expect(plexRes.event).toBe("library.new");

    const indexed = db
      .prepare("SELECT title, tmdb_id FROM plex_library_items WHERE plex_rating_key = 'rk-999'")
      .get() as { title: string; tmdb_id: string };
    expect(indexed).toEqual({ title: "Dune: Part Two", tmdb_id: "693134" });
  });
});
