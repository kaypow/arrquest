import type Database from "better-sqlite3";
import nodemailer from "nodemailer";
import {
  generateVAPIDKeys,
  sendNotification,
  setVapidDetails,
} from "web-push";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getDb, getSetting, setSetting } from "@/lib/db";

export type NotificationChannelType = "discord" | "telegram" | "email" | "webpush";

export type NotificationEventType =
  | "request_pending"
  | "request_approved"
  | "request_declined"
  | "request_available"
  | "issue_reported";

export const ALL_NOTIFICATION_EVENTS: NotificationEventType[] = [
  "request_pending",
  "request_approved",
  "request_declined",
  "request_available",
  "issue_reported",
];

export interface DiscordConfig {
  webhookUrl: string;
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

export interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  adminEmail: string;
}

export interface WebPushConfig {
  subject: string;
}

export interface NotificationPayload {
  event: NotificationEventType;
  title: string;
  message: string;
  mediaTitle?: string;
  targetUserId?: number;
  targetEmail?: string | null;
  urlPath?: string;
}

interface ChannelRow {
  channel_type: NotificationChannelType;
  is_enabled: number;
  config_enc: string;
  events_json: string;
  updated_at: string;
}

export function normalizeVapidSubject(raw?: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return "mailto:admin@arrquest.local";
  }
  if (/^(mailto:|https:\/\/)/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.includes("@") && !trimmed.includes("://")) {
    return `mailto:${trimmed}`;
  }
  return trimmed;
}

export function getOrCreateVapidKeys(db: Database.Database = getDb()): {
  publicKey: string;
  privateKey: string;
} {
  const pub = getSetting("vapid_public_key", db);
  const privEnc = getSetting("vapid_private_key_enc", db);

  if (pub && privEnc) {
    try {
      return { publicKey: pub, privateKey: decryptSecret(privEnc) };
    } catch {
      // Regenerate if unreadable
    }
  }

  const generated = generateVAPIDKeys();
  setSetting("vapid_public_key", generated.publicKey, db);
  setSetting("vapid_private_key_enc", encryptSecret(generated.privateKey), db);
  return generated;
}

function parseEvents(raw: string): NotificationEventType[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NotificationEventType[]) : ALL_NOTIFICATION_EVENTS;
  } catch {
    return ALL_NOTIFICATION_EVENTS;
  }
}

export function getNotificationChannels(db: Database.Database = getDb()) {
  const rows = db
    .prepare("SELECT * FROM notification_channels")
    .all() as ChannelRow[];

  const map = new Map<NotificationChannelType, ChannelRow>();
  for (const r of rows) map.set(r.channel_type, r);

  const channels: NotificationChannelType[] = [
    "discord",
    "telegram",
    "email",
    "webpush",
  ];

  return channels.map((type) => {
    const row = map.get(type);
    let safeConfig: Record<string, unknown> = {};
    if (row?.config_enc) {
      try {
        const decrypted = JSON.parse(decryptSecret(row.config_enc)) as Record<
          string,
          unknown
        >;
        // Mask secrets when returning to Admin UI
        safeConfig = { ...decrypted };
        if ("webhookUrl" in safeConfig && safeConfig.webhookUrl) {
          safeConfig.hasWebhookUrl = true;
          safeConfig.webhookUrl = "";
        }
        if ("botToken" in safeConfig && safeConfig.botToken) {
          safeConfig.hasBotToken = true;
          safeConfig.botToken = "";
        }
        if ("pass" in safeConfig && safeConfig.pass) {
          safeConfig.hasPass = true;
          safeConfig.pass = "";
        }
      } catch {
        safeConfig = {};
      }
    }

    return {
      channelType: type,
      isEnabled: Boolean(row?.is_enabled),
      events: row ? parseEvents(row.events_json) : ALL_NOTIFICATION_EVENTS,
      config: safeConfig,
    };
  });
}

export function saveNotificationChannel(
  params: {
    channelType: NotificationChannelType;
    isEnabled: boolean;
    config: Record<string, unknown>;
    events?: NotificationEventType[];
  },
  db: Database.Database = getDb()
): void {
  const existing = db
    .prepare("SELECT config_enc FROM notification_channels WHERE channel_type = ?")
    .get(params.channelType) as { config_enc: string } | undefined;

  let prevConfig: Record<string, unknown> = {};
  if (existing?.config_enc) {
    try {
      prevConfig = JSON.parse(decryptSecret(existing.config_enc));
    } catch {
      prevConfig = {};
    }
  }

  // Keep existing secret fields if omitted/empty on update
  const merged: Record<string, unknown> = { ...prevConfig, ...params.config };
  for (const secretKey of ["webhookUrl", "botToken", "pass"]) {
    if (
      params.config[secretKey] === "" &&
      typeof prevConfig[secretKey] === "string" &&
      prevConfig[secretKey]
    ) {
      merged[secretKey] = prevConfig[secretKey];
    }
  }

  const eventsJson = JSON.stringify(params.events || ALL_NOTIFICATION_EVENTS);
  const configEnc = encryptSecret(JSON.stringify(merged));

  db.prepare(
    `INSERT INTO notification_channels (channel_type, is_enabled, config_enc, events_json, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(channel_type) DO UPDATE SET
       is_enabled = excluded.is_enabled,
       config_enc = excluded.config_enc,
       events_json = excluded.events_json,
       updated_at = datetime('now')`
  ).run(params.channelType, params.isEnabled ? 1 : 0, configEnc, eventsJson);
}

function eventColor(event: NotificationEventType): number {
  switch (event) {
    case "request_available":
      return 0x28c76f;
    case "request_declined":
    case "issue_reported":
      return 0xef5350;
    default:
      return 0xe5a00d;
  }
}

async function sendDiscord(config: DiscordConfig, payload: NotificationPayload) {
  if (!config.webhookUrl) return;
  const res = await fetch(config.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "Arrquest",
      embeds: [
        {
          title: payload.title,
          description: payload.message,
          color: eventColor(payload.event),
          timestamp: new Date().toISOString(),
        },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Discord webhook failed (${res.status})`);
  }
}

async function sendTelegram(
  config: TelegramConfig,
  payload: NotificationPayload
) {
  if (!config.botToken || !config.chatId) return;
  const text = `<b>${payload.title}</b>\n${payload.message}`;
  const res = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(config.botToken)}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text,
        parse_mode: "HTML",
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`Telegram sendMessage failed (${res.status})`);
  }
}

async function sendEmail(config: EmailConfig, payload: NotificationPayload) {
  if (!config.host || !config.from) return;
  const isAdminEvent =
    payload.event === "request_pending" || payload.event === "issue_reported";
  const recipient = isAdminEvent
    ? config.adminEmail
    : payload.targetEmail || config.adminEmail;
  if (!recipient) return;

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: Number(config.port) || 587,
    secure: Boolean(config.secure),
    ...(config.user ? { auth: { user: config.user, pass: config.pass } } : {}),
  });

  await transporter.sendMail({
    from: config.from,
    to: recipient,
    subject: `[Arrquest] ${payload.title}`,
    text: payload.message,
  });
}

async function sendWebPush(
  config: WebPushConfig,
  payload: NotificationPayload,
  db: Database.Database,
  options?: { strict?: boolean }
) {
  const { publicKey, privateKey } = getOrCreateVapidKeys(db);
  setVapidDetails(
    normalizeVapidSubject(config.subject),
    publicKey,
    privateKey
  );

  const isAdminEvent =
    payload.event === "request_pending" || payload.event === "issue_reported";

  const subs = (
    isAdminEvent
      ? db
          .prepare(
            `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
             FROM push_subscriptions ps
             JOIN users u ON u.id = ps.user_id
             WHERE u.role = 'admin'`
          )
          .all()
      : payload.targetUserId
      ? db
          .prepare(
            `SELECT id, endpoint, p256dh, auth
             FROM push_subscriptions
             WHERE user_id = ?`
          )
          .all(payload.targetUserId)
      : []
  ) as Array<{ id: number; endpoint: string; p256dh: string; auth: string }>;

  if (options?.strict && subs.length === 0) {
    throw new Error(
      "No subscribed browsers found for your account. Click 'Enable on This Browser' first."
    );
  }

  let firstError: unknown = null;
  for (const sub of subs) {
    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify({
          title: payload.title,
          body: payload.message,
          url: payload.urlPath || "/",
        })
      );
    } catch (err: unknown) {
      const statusCode =
        typeof err === "object" && err !== null && "statusCode" in err
          ? (err as { statusCode?: number }).statusCode
          : undefined;
      if (statusCode === 404 || statusCode === 410) {
        db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(sub.id);
      }
      if (options?.strict && !firstError) {
        firstError = err;
      }
    }
  }

  if (options?.strict && firstError) {
    throw firstError instanceof Error
      ? firstError
      : new Error("Failed to send Web Push notification.");
  }
}

/**
 * Dispatches a notification across all enabled channels subscribed to the event.
 * Failures on individual channels are logged and never block request workflows.
 */
export async function dispatchNotification(
  payload: NotificationPayload,
  db: Database.Database = getDb()
): Promise<{ sent: NotificationChannelType[]; errors: string[] }> {
  const rows = db
    .prepare("SELECT * FROM notification_channels WHERE is_enabled = 1")
    .all() as ChannelRow[];

  const sent: NotificationChannelType[] = [];
  const errors: string[] = [];

  for (const row of rows) {
    const events = parseEvents(row.events_json);
    if (!events.includes(payload.event)) continue;

    try {
      const cfg = row.config_enc
        ? JSON.parse(decryptSecret(row.config_enc))
        : {};

      if (row.channel_type === "discord") {
        await sendDiscord(cfg as DiscordConfig, payload);
      } else if (row.channel_type === "telegram") {
        await sendTelegram(cfg as TelegramConfig, payload);
      } else if (row.channel_type === "email") {
        await sendEmail(cfg as EmailConfig, payload);
      } else if (row.channel_type === "webpush") {
        await sendWebPush(cfg as WebPushConfig, payload, db);
      }
      sent.push(row.channel_type);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${row.channel_type}: ${msg}`);
      console.warn(`Notification dispatch failed (${row.channel_type}):`, msg);
    }
  }

  return { sent, errors };
}

export async function sendTestNotification(
  channelType: NotificationChannelType,
  userId: number,
  userEmail: string | null,
  db: Database.Database = getDb()
): Promise<void> {
  const row = db
    .prepare("SELECT * FROM notification_channels WHERE channel_type = ?")
    .get(channelType) as ChannelRow | undefined;

  if (!row || !row.config_enc) {
    throw new Error(`Channel "${channelType}" is not configured yet.`);
  }

  const cfg = JSON.parse(decryptSecret(row.config_enc));
  const testPayload: NotificationPayload = {
    event: "request_available",
    title: "Arrquest Test Notification",
    message: `Your ${channelType} notification channel is connected and working.`,
    targetUserId: userId,
    targetEmail: userEmail,
    urlPath: "/admin",
  };

  if (channelType === "discord") {
    await sendDiscord(cfg as DiscordConfig, testPayload);
  } else if (channelType === "telegram") {
    await sendTelegram(cfg as TelegramConfig, testPayload);
  } else if (channelType === "email") {
    await sendEmail(cfg as EmailConfig, testPayload);
  } else if (channelType === "webpush") {
    await sendWebPush(cfg as WebPushConfig, testPayload, db, { strict: true });
  }
}
