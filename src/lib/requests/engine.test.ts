import { describe, expect, it } from "vitest";
import type { FulfillmentAdapter } from "@/lib/adapters/types";
import { upsertPlexUser, type SessionUser } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto";
import { createDatabase } from "@/lib/db";
import {
  approveAndFulfillRequest,
  cancelMediaRequest,
  canTransitionStatus,
  createMediaRequest,
  declineRequest,
  getRequestById,
  RequestActionError,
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

  it("allows admins to cancel failed requests and enforces owner permissions", async () => {
    const db = createDatabase(":memory:");
    const admin = upsertPlexUser(
      { plexId: "1", username: "owner", email: null, avatarUrl: null },
      db
    );
    const friend = upsertPlexUser(
      { plexId: "2", username: "friend", email: null, avatarUrl: null },
      db
    );
    const otherUser = upsertPlexUser(
      { plexId: "3", username: "other", email: null, avatarUrl: null },
      db
    );

    const pendingReq = await createMediaRequest(
      {
        user: { ...friend, effective_approval_mode: "manual" },
        mediaType: "movie",
        externalId: "101",
        title: "Pending Movie",
      },
      db
    );

    // Non-owner cannot cancel someone else's pending request
    expect(() =>
      cancelMediaRequest(
        { requestId: pendingReq.id, userId: otherUser.id, isAdmin: false },
        db
      )
    ).toThrowError(RequestActionError);
    try {
      cancelMediaRequest(
        { requestId: pendingReq.id, userId: otherUser.id, isAdmin: false },
        db
      );
    } catch (err) {
      expect((err as RequestActionError).statusCode).toBe(403);
    }

    // Owner can cancel their own pending request
    cancelMediaRequest(
      { requestId: pendingReq.id, userId: friend.id, isAdmin: false },
      db
    );
    expect(getRequestById(pendingReq.id, db)).toBeNull();

    // Auto-approved request with no service configured becomes failed
    const failedReq = await createMediaRequest(
      {
        user: { ...friend, effective_approval_mode: "auto" },
        mediaType: "movie",
        externalId: "102",
        title: "Failed Movie",
      },
      db
    );
    expect(failedReq.status).toBe("failed");

    // Non-admin owner cannot cancel a failed request
    try {
      cancelMediaRequest(
        { requestId: failedReq.id, userId: friend.id, isAdmin: false },
        db
      );
      expect.unreachable("Expected 403 error for non-admin failed cancel");
    } catch (err) {
      expect(err).toBeInstanceOf(RequestActionError);
      expect((err as RequestActionError).statusCode).toBe(403);
    }

    // Admin can cancel the failed request
    cancelMediaRequest(
      { requestId: failedReq.id, userId: admin.id, isAdmin: true },
      db
    );
    expect(getRequestById(failedReq.id, db)).toBeNull();

    // Missing request throws 404
    try {
      cancelMediaRequest(
        { requestId: 999999, userId: admin.id, isAdmin: true },
        db
      );
      expect.unreachable("Expected 404 error for missing request");
    } catch (err) {
      expect(err).toBeInstanceOf(RequestActionError);
      expect((err as RequestActionError).statusCode).toBe(404);
    }
  });
});
