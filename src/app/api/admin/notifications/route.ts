import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import {
  ALL_NOTIFICATION_EVENTS,
  getNotificationChannels,
  saveNotificationChannel,
  sendTestNotification,
  type NotificationEventType,
} from "@/lib/notifications/dispatcher";

const SaveChannelSchema = z.object({
  channelType: z.enum(["discord", "telegram", "email", "webpush"]),
  isEnabled: z.boolean(),
  config: z.record(z.string(), z.unknown()).default({}),
  events: z
    .array(
      z.enum([
        "request_pending",
        "request_approved",
        "request_declined",
        "request_available",
        "issue_reported",
      ])
    )
    .optional(),
});

const TestChannelSchema = z.object({
  channelType: z.enum(["discord", "telegram", "email", "webpush"]),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  return NextResponse.json({
    channels: getNotificationChannels(),
    availableEvents: ALL_NOTIFICATION_EVENTS,
  });
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = SaveChannelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid notification channel payload" },
      { status: 400 }
    );
  }

  saveNotificationChannel({
    channelType: parsed.data.channelType,
    isEnabled: parsed.data.isEnabled,
    config: parsed.data.config,
    events: parsed.data.events as NotificationEventType[] | undefined,
  });

  return NextResponse.json({ channels: getNotificationChannels() });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = TestChannelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid channel type" }, { status: 400 });
  }

  try {
    await sendTestNotification(parsed.data.channelType, user.id, user.email);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Test notification failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
