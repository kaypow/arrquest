import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getOrCreateVapidKeys } from "@/lib/notifications/dispatcher";

const SubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const UnsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const db = getDb();
  const { publicKey } = getOrCreateVapidKeys(db);
  const channelRow = db
    .prepare(
      "SELECT is_enabled FROM notification_channels WHERE channel_type = 'webpush'"
    )
    .get() as { is_enabled: number } | undefined;
  const subCountRow = db
    .prepare("SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?")
    .get(user.id) as { count: number };

  return NextResponse.json({
    vapidPublicKey: publicKey,
    enabled: Boolean(channelRow?.is_enabled),
    subscriptionCount: subCountRow.count,
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = SubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth`
  ).run(user.id, parsed.data.endpoint, parsed.data.keys.p256dh, parsed.data.keys.auth);

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UnsubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid unsubscribe payload" }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?"
  ).run(user.id, parsed.data.endpoint);

  return NextResponse.json({ ok: true });
}
