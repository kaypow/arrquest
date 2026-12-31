import { describe, expect, it } from "vitest";
import type { FulfillmentAdapter } from "@/lib/adapters/types";
import { upsertPlexUser, type SessionUser } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto";
import { createDatabase } from "@/lib/db";
import {
  approveAndFulfillRequest,
  canTransitionStatus,
  createMediaRequest,
  declineRequest,
} from "./engine";

function makeFakeAdapter(status: "processing" | "available" = "processing"): FulfillmentAdapter {
  return {
    adapterType: "radarr",
    mediaType: "movie",
    async testConnection() {
      return { ok: true, version: "5.0.0" };
    },
    async getCapabilities() {
      return { qualityProfiles: [], rootFolders: [], tags: [] };
    },
    async submitRequest() {
      return { externalServiceId: "100", status, message: "Dispatched" };
    },
  };
}

describe("request engine & state machine", () => {
  it("enforces valid request lifecycle transitions", () => {
    expect(canTransitionStatus("pending", "approved")).toBe(true);
    expect(canTransitionStatus("pending", "declined")).toBe(true);
    expect(canTransitionStatus("failed", "approved")).toBe(true);
    expect(canTransitionStatus("available", "declined")).toBe(false);
  });

  it("queues manual users as pending and lets admins approve and dispatch", async () => {
    const db = createDatabase(":memory:");
    const admin = upsertPlexUser(
      { plexId: "1", username: "owner", email: null, avatarUrl: null },
      db
    );
    const friend = upsertPlexUser(
      { plexId: "2", username: "friend", email: null, avatarUrl: null },
      db
    );

    db.prepare(
      `INSERT INTO service_connections (name, adapter_type, media_type, base_url, api_key_enc, is_default, is_enabled)
       VALUES ('Radarr', 'radarr', 'movie', 'http://radarr:7878', ?, 1, 1)`
    ).run(encryptSecret("secret-key"));

    const friendSession: SessionUser = {
      ...friend,
      effective_approval_mode: "manual",
    };

    const created = await createMediaRequest(
      {
        user: friendSession,
        mediaType: "movie",
        externalId: "603",
        title: "The Matrix",
        year: 1999,
      },
      db
    );

    expect(created.status).toBe("pending");

    const approved = await approveAndFulfillRequest(
      {
        requestId: created.id,
        adminUserId: admin.id,
        adapterFactory: () => makeFakeAdapter("processing"),
      },
      db
    );

    expect(approved.status).toBe("processing");
    expect(approved.decider_username).toBe("owner");
    expect(approved.service_name).toBe("Radarr");
  });

  it("auto-approves and immediately dispatches for auto-approve users", async () => {
    const db = createDatabase(":memory:");
    const admin = upsertPlexUser(
      { plexId: "1", username: "owner", email: null, avatarUrl: null },
      db
    );

    db.prepare(
      `INSERT INTO service_connections (name, adapter_type, media_type, base_url, api_key_enc, is_default, is_enabled)
       VALUES ('Radarr', 'radarr', 'movie', 'http://radarr:7878', ?, 1, 1)`
    ).run(encryptSecret("secret-key"));

    const adminSession: SessionUser = {
      ...admin,
      effective_approval_mode: "auto",
    };

    const created = await createMediaRequest(
      {
        user: adminSession,
        mediaType: "movie",
        externalId: "157336",
        title: "Interstellar",
        year: 2014,
        adapterFactory: () => makeFakeAdapter("processing"),
      },
      db
    );

    expect(created.status).toBe("processing");
  });

  it("allows admins to decline pending requests with a reason", async () => {
    const db = createDatabase(":memory:");
    const admin = upsertPlexUser(
      { plexId: "1", username: "owner", email: null, avatarUrl: null },
      db
    );
    const friend = upsertPlexUser(
      { plexId: "2", username: "friend", email: null, avatarUrl: null },
      db
    );

    const created = await createMediaRequest(
      {
        user: { ...friend, effective_approval_mode: "manual" },
        mediaType: "movie",
        externalId: "999",
        title: "Test Movie",
      },
      db
    );

    const declined = declineRequest(
      {
        requestId: created.id,
        adminUserId: admin.id,
        note: "Not released digitally yet",
      },
      db
    );

    expect(declined.status).toBe("declined");
    expect(declined.decision_note).toBe("Not released digitally yet");
  });
});
