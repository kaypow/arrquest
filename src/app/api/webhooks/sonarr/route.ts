import { NextRequest, NextResponse } from "next/server";
import { handleSonarrWebhook, verifyWebhookSecret } from "@/lib/webhooks/handlers";

export async function POST(req: NextRequest) {
  const secret =
    req.nextUrl.searchParams.get("secret") ||
    req.headers.get("x-arrquest-secret");

  if (!verifyWebhookSecret(secret)) {
    return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const result = await handleSonarrWebhook(body);
  return NextResponse.json({ ok: true, ...result });
}
