import { NextResponse } from "next/server";
import { getOrCreateClientIdentifier } from "@/lib/db";
import { buildPlexAuthUrl, createPlexPin } from "@/lib/plex/oauth";

export async function POST() {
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
    console.error("Failed to create Plex PIN:", error);
    return NextResponse.json(
      { error: "Unable to initiate Plex sign-in. Please try again." },
      { status: 502 }
    );
  }
}
