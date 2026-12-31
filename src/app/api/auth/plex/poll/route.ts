import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildSessionCookieOptions,
  createSession,
  upsertPlexUser,
} from "@/lib/auth/session";
import { isRequestHttps } from "@/lib/config";
import { encryptSecret } from "@/lib/crypto";
import {
  getDb,
  getOrCreateClientIdentifier,
  getSetting,
  setSetting,
} from "@/lib/db";
import {
  checkPlexPin,
  getPlexServers,
  getPlexUser,
  verifyPlexServerAccess,
} from "@/lib/plex/oauth";

const PollSchema = z.object({
  pinId: z.number().int().positive(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = PollSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid pinId" }, { status: 400 });
    }

    const db = getDb();
    const clientIdentifier = getOrCreateClientIdentifier(db);
    const pin = await checkPlexPin(clientIdentifier, parsed.data.pinId);

    if (!pin.authToken) {
      return NextResponse.json({ authenticated: false });
    }

    const plexUser = await getPlexUser(clientIdentifier, pin.authToken);
    const existingUsers = (
      db.prepare("SELECT COUNT(*) as count FROM users").get() as {
        count: number;
      }
    ).count;

    const configuredMachineId = getSetting("plex_machine_id", db) || "";

    // Enforce Plex server membership for non-bootstrap users when configured
    if (existingUsers > 0 && configuredMachineId) {
      const hasAccess = await verifyPlexServerAccess(
        clientIdentifier,
        pin.authToken,
        configuredMachineId
      );
      if (!hasAccess) {
        return NextResponse.json(
          {
            error:
              "Your Plex account does not have access to this Plex Media Server.",
          },
          { status: 403 }
        );
      }
    }

    const user = upsertPlexUser(
      {
        plexId: plexUser.id,
        username: plexUser.username,
        email: plexUser.email,
        avatarUrl: plexUser.thumb,
      },
      db
    );

    if (!user.is_active) {
      return NextResponse.json(
        { error: "This account has been disabled by an administrator." },
        { status: 403 }
      );
    }

    // If first-time Admin login, store encrypted Plex token and auto-detect owned server
    if (user.role === "admin") {
      setSetting("plex_admin_token_enc", encryptSecret(pin.authToken), db);
      if (!configuredMachineId) {
        try {
          const servers = await getPlexServers(clientIdentifier, pin.authToken);
          const owned = servers.find((s) => s.owned) || servers[0];
          if (owned) {
            setSetting("plex_machine_id", owned.clientIdentifier, db);
            setSetting("plex_server_name", owned.name, db);
            const preferredConn =
              owned.connections.find((c) => c.local) || owned.connections[0];
            if (preferredConn && !getSetting("plex_server_url", db)) {
              setSetting("plex_server_url", preferredConn.uri, db);
            }
          }
        } catch (err) {
          console.warn("Could not auto-detect Plex server on admin login:", err);
        }
      }
    }

    const session = createSession(user.id, db);
    const response = NextResponse.json({
      authenticated: true,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
      },
    });

    response.cookies.set(
      buildSessionCookieOptions(session.expiresAt, isRequestHttps(req.headers)).name,
      session.token,
      buildSessionCookieOptions(session.expiresAt, isRequestHttps(req.headers))
    );

    return response;
  } catch (error) {
    console.error("Failed to poll Plex PIN:", error);
    return NextResponse.json(
      { error: "Authentication check failed. Please try again." },
      { status: 500 }
    );
  }
}
