import { NextRequest, NextResponse } from "next/server";
import { getOrCreateClientIdentifier } from "@/lib/db";
import { logger } from "@/lib/logger";
import { buildPlexAuthUrl, createPlexPin } from "@/lib/plex/oauth";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({
    key: `plex-pin:${ip}`,
    limit: 15,
    windowMs: 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait a minute and try again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const clientIdentifier = getOrCreateClientIdentifier();
    const pin = await createPlexPin(clientIdentifier);
    const authUrl = buildPlexAuthUrl({
      clientIdentifier,
      code: pin.code,
    });

    return NextResponse.json({
      pinId: pin.id,
      code: pin.code,
      authUrl,
      expiresAt: pin.expiresAt,
    });
  } catch (error) {
    logger.error("Failed to create Plex PIN", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Unable to initiate Plex sign-in. Please try again." },
      { status: 502 }
    );
  }
}
