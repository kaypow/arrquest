import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getRequestOrigin } from "@/lib/config";
import {
  getOrCreateWebhookSecret,
  regenerateWebhookSecret,
} from "@/lib/webhooks/handlers";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const origin = getRequestOrigin(req.headers);
  const secret = getOrCreateWebhookSecret();

  return NextResponse.json({
    secret,
    urls: {
      radarr: `${origin}/api/webhooks/radarr?secret=${secret}`,
      sonarr: `${origin}/api/webhooks/sonarr?secret=${secret}`,
      plex: `${origin}/api/webhooks/plex?secret=${secret}`,
    },
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const origin = getRequestOrigin(req.headers);
  const secret = regenerateWebhookSecret();

  return NextResponse.json({
    secret,
    urls: {
      radarr: `${origin}/api/webhooks/radarr?secret=${secret}`,
      sonarr: `${origin}/api/webhooks/sonarr?secret=${secret}`,
      plex: `${origin}/api/webhooks/plex?secret=${secret}`,
    },
  });
}
