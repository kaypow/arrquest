"use client";

import { useEffect, useState } from "react";
import { Bell, Copy, RefreshCw, Save, Send } from "lucide-react";

interface ChannelItem {
  channelType: "discord" | "telegram" | "email" | "webpush";
  isEnabled: boolean;
  events: string[];
  config: Record<string, unknown>;
}

interface WebhookUrls {
  secret: string;
  urls: {
    radarr: string;
    sonarr: string;
    plex: string;
  };
}

interface AdminNotificationsTabProps {
  onFlash: (type: "success" | "error", text: string) => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function AdminNotificationsTab({ onFlash }: AdminNotificationsTabProps) {
  const [channels, setChannels] = useState<Record<string, ChannelItem>>({});
  const [webhooks, setWebhooks] = useState<WebhookUrls | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [notifRes, whRes] = await Promise.all([
          fetch("/api/admin/notifications"),
          fetch("/api/admin/webhooks"),
        ]);
        if (!active) return;
        if (notifRes.ok) {
          const data = await notifRes.json();
          const byType: Record<string, ChannelItem> = {};
          for (const ch of (data.channels || []) as ChannelItem[]) {
            byType[ch.channelType] = ch;
          }
          setChannels(byType);
        }
        if (whRes.ok) {
          setWebhooks(await whRes.json());
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function updateChannelField(
    type: ChannelItem["channelType"],
    patch: Partial<ChannelItem>
  ) {
    setChannels((prev) => ({
      ...prev,
      [type]: {
        ...(prev[type] || {
          channelType: type,
          isEnabled: false,
          events: [],
          config: {},
        }),
        ...patch,
      },
    }));
  }

  function updateConfigField(
    type: ChannelItem["channelType"],
    key: string,
    value: unknown
  ) {
    setChannels((prev) => {
      const cur = prev[type] || {
        channelType: type,
        isEnabled: false,
        events: [],
        config: {},
      };
      return {
        ...prev,
        [type]: {
          ...cur,
          config: { ...cur.config, [key]: value },
        },
      };
    });
  }

  async function saveChannel(type: ChannelItem["channelType"]) {
    const ch = channels[type];
    if (!ch) return;
    setBusyKey(`save-${type}`);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelType: type,
          isEnabled: ch.isEnabled,
          config: ch.config,
          events: ch.events,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      const byType: Record<string, ChannelItem> = {};
      for (const item of (data.channels || []) as ChannelItem[]) {
        byType[item.channelType] = item;
      }
      setChannels(byType);
      onFlash("success", `Saved ${type} notification settings.`);
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusyKey(null);
    }
  }

  async function testChannel(type: ChannelItem["channelType"]) {
    setBusyKey(`test-${type}`);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelType: type }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Test failed");
      onFlash("success", `Sent test notification via ${type}.`);
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Test failed");
    } finally {
      setBusyKey(null);
    }
  }

  async function subscribeBrowserPush() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      onFlash("error", "Web Push is not supported in this browser.");
      return;
    }
    setBusyKey("subscribe-push");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        throw new Error("Browser notification permission was denied.");
      }
      const keyRes = await fetch("/api/push/subscribe");
      const { vapidPublicKey } = await keyRes.json();
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!saveRes.ok) throw new Error("Failed to save push subscription");
      onFlash("success", "Subscribed this browser to Arrquest push notifications.");
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Push setup failed");
    } finally {
      setBusyKey(null);
    }
  }

  async function regenerateSecret() {
    setBusyKey("regen-wh");
    try {
      const res = await fetch("/api/admin/webhooks", { method: "POST" });
      if (!res.ok) throw new Error("Failed to regenerate secret");
      setWebhooks(await res.json());
      onFlash("success", "Regenerated inbound webhook secret.");
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Regenerate failed");
    } finally {
      setBusyKey(null);
    }
  }

  function copyUrl(label: string, url: string) {
    void navigator.clipboard?.writeText(url);
    onFlash("success", `Copied ${label} webhook URL.`);
  }

  if (loading) {
    return (
      <section className="panel">
        <p style={{ color: "var(--text-secondary)" }}>Loading notification settings…</p>
      </section>
    );
  }

  const discord = channels.discord;
  const telegram = channels.telegram;
  const email = channels.email;
  const webpush = channels.webpush;

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Inbound Webhooks (Radarr, Sonarr &amp; Plex)</h2>
            <p className="panel-desc">
              Paste these URLs into Radarr/Sonarr (Settings → Connect → Webhook,
              select On Grab &amp; On Import/Download) or Plex Webhooks to
              automatically mark requests as Available and notify users.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busyKey === "regen-wh"}
            onClick={regenerateSecret}
          >
            <RefreshCw size={14} />
            <span>Regenerate Secret</span>
          </button>
        </div>

        {webhooks && (
          <div className="service-list">
            {(
              [
                ["Radarr", webhooks.urls.radarr],
                ["Sonarr", webhooks.urls.sonarr],
                ["Plex", webhooks.urls.plex],
              ] as const
            ).map(([label, url]) => (
              <div key={label} className="service-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{label} Webhook</div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--text-muted)",
                      wordBreak: "break-all",
                      marginTop: 2,
                    }}
                  >
                    {url}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => copyUrl(label, url)}
                >
                  <Copy size={14} />
                  <span>Copy</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Discord */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Discord Webhook</h2>
            <p className="panel-desc">Send rich embed notifications to a Discord channel.</p>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input
              type="checkbox"
              checked={Boolean(discord?.isEnabled)}
              onChange={(e) =>
                updateChannelField("discord", { isEnabled: e.target.checked })
              }
            />
            Enabled
          </label>
        </div>

        <div className="field">
          <label>
            Webhook URL{" "}
            {Boolean(discord?.config.hasWebhookUrl) && (
              <span style={{ color: "var(--success)" }}>(Saved)</span>
            )}
          </label>
          <input
            type="password"
            className="input"
            value={String(discord?.config.webhookUrl || "")}
            onChange={(e) =>
              updateConfigField("discord", "webhookUrl", e.target.value)
            }
            placeholder={
              discord?.config.hasWebhookUrl
                ? "Leave blank to keep saved webhook URL"
                : "https://discord.com/api/webhooks/..."
            }
          />
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyKey === "save-discord"}
            onClick={() => saveChannel("discord")}
          >
            <Save size={14} /> Save
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busyKey === "test-discord"}
            onClick={() => testChannel("discord")}
          >
            <Send size={14} /> Send Test
          </button>
        </div>
      </section>

      {/* Telegram */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Telegram Bot</h2>
            <p className="panel-desc">Send request and availability alerts via Telegram Bot API.</p>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input
              type="checkbox"
              checked={Boolean(telegram?.isEnabled)}
              onChange={(e) =>
                updateChannelField("telegram", { isEnabled: e.target.checked })
              }
            />
            Enabled
          </label>
        </div>

        <div className="form-grid">
          <div className="field">
            <label>
              Bot Token{" "}
              {Boolean(telegram?.config.hasBotToken) && (
                <span style={{ color: "var(--success)" }}>(Saved)</span>
              )}
            </label>
            <input
              type="password"
              className="input"
              value={String(telegram?.config.botToken || "")}
              onChange={(e) =>
                updateConfigField("telegram", "botToken", e.target.value)
              }
              placeholder={
                telegram?.config.hasBotToken
                  ? "Leave blank to keep saved bot token"
                  : "123456:ABC-DEF..."
              }
            />
          </div>
          <div className="field">
            <label>Chat ID</label>
            <input
              className="input"
              value={String(telegram?.config.chatId || "")}
              onChange={(e) =>
                updateConfigField("telegram", "chatId", e.target.value)
              }
              placeholder="-1001234567890"
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyKey === "save-telegram"}
            onClick={() => saveChannel("telegram")}
          >
            <Save size={14} /> Save
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busyKey === "test-telegram"}
            onClick={() => testChannel("telegram")}
          >
            <Send size={14} /> Send Test
          </button>
        </div>
      </section>

      {/* Email (SMTP) */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Email (SMTP)</h2>
            <p className="panel-desc">
              Notifies admins on pending requests/issues and emails users when their
              requests are approved or available.
            </p>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input
              type="checkbox"
              checked={Boolean(email?.isEnabled)}
              onChange={(e) =>
                updateChannelField("email", { isEnabled: e.target.checked })
              }
            />
            Enabled
          </label>
        </div>

        <div className="form-grid">
          <div className="field">
            <label>SMTP Host</label>
            <input
              className="input"
              value={String(email?.config.host || "")}
              onChange={(e) => updateConfigField("email", "host", e.target.value)}
              placeholder="smtp.gmail.com"
            />
          </div>
          <div className="field">
            <label>SMTP Port</label>
            <input
              className="input"
              type="number"
              value={String(email?.config.port || "587")}
              onChange={(e) =>
                updateConfigField("email", "port", Number(e.target.value))
              }
            />
          </div>
          <div className="field">
            <label>SMTP Username</label>
            <input
              className="input"
              value={String(email?.config.user || "")}
              onChange={(e) => updateConfigField("email", "user", e.target.value)}
            />
          </div>
          <div className="field">
            <label>
              SMTP Password{" "}
              {Boolean(email?.config.hasPass) && (
                <span style={{ color: "var(--success)" }}>(Saved)</span>
              )}
            </label>
            <input
              type="password"
              className="input"
              value={String(email?.config.pass || "")}
              onChange={(e) => updateConfigField("email", "pass", e.target.value)}
              placeholder={email?.config.hasPass ? "Leave blank to keep saved password" : ""}
            />
          </div>
          <div className="field">
            <label>From Address</label>
            <input
              className="input"
              value={String(email?.config.from || "")}
              onChange={(e) => updateConfigField("email", "from", e.target.value)}
              placeholder="Arrquest <noreply@example.com>"
            />
          </div>
          <div className="field">
            <label>Admin Recipient Email</label>
            <input
              className="input"
              value={String(email?.config.adminEmail || "")}
              onChange={(e) =>
                updateConfigField("email", "adminEmail", e.target.value)
              }
              placeholder="you@example.com"
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyKey === "save-email"}
            onClick={() => saveChannel("email")}
          >
            <Save size={14} /> Save
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busyKey === "test-email"}
            onClick={() => testChannel("email")}
          >
            <Send size={14} /> Send Test
          </button>
        </div>
      </section>

      {/* Web Push */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Web Push (PWA Browser &amp; Phone)</h2>
            <p className="panel-desc">
              Uses auto-generated VAPID keys stored in SQLite for direct browser/PWA
              push notifications over HTTPS.
            </p>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input
              type="checkbox"
              checked={Boolean(webpush?.isEnabled)}
              onChange={(e) =>
                updateChannelField("webpush", { isEnabled: e.target.checked })
              }
            />
            Enabled
          </label>
        </div>

        <div className="field">
          <label>VAPID Contact Subject</label>
          <input
            className="input"
            value={String(webpush?.config.subject || "mailto:admin@arrquest.local")}
            onChange={(e) =>
              updateConfigField("webpush", "subject", e.target.value)
            }
          />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyKey === "save-webpush"}
            onClick={() => saveChannel("webpush")}
          >
            <Save size={14} /> Save
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busyKey === "subscribe-push"}
            onClick={subscribeBrowserPush}
          >
            <Bell size={14} /> Enable on This Browser
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busyKey === "test-webpush"}
            onClick={() => testChannel("webpush")}
          >
            <Send size={14} /> Send Test
          </button>
        </div>
      </section>
    </>
  );
}
