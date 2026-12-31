import { NextRequest, NextResponse } from "next/server";
import { handlePlexWebhook, verifyWebhookSecret } from "@/lib/webhooks/handlers";

export async function POST(req: NextRequest) {
  const secret =
    req.nextUrl.searchParams.get("secret") ||
    req.headers.get("x-arrquest-secret");

  if (!verifyWebhookSecret(secret)) {
    return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") || "";
  let payload: Record<string, unknown> | null = null;

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData().catch(() => null);
    const raw = formData?.get("payload");
    if (typeof raw === "string") {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = null;
      }
    }
  } else {
    payload = await req.json().catch(() => null);
  }

  if (!payload) {
    return NextResponse.json({ error: "Invalid Plex webhook payload" }, { status: 400 });
  }

  const result = await handlePlexWebhook(payload);
  return NextResponse.json({ ok: true, ...result });
}
