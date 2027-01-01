"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, BellRing, Loader2, X } from "lucide-react";
import {
  getBrowserPushSupport,
  getExistingBrowserSubscription,
  PUSH_STATE_CHANGED_EVENT,
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
  type BrowserPushSupport,
} from "@/lib/push/client";

interface PushNotificationBellProps {
  isAdmin: boolean;
}

interface PushStatusState {
  loaded: boolean;
  channelEnabled: boolean;
  subscribed: boolean;
  permission: NotificationPermission | "unsupported";
  support: BrowserPushSupport;
}

export function PushNotificationBell({ isAdmin }: PushNotificationBellProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [status, setStatus] = useState<PushStatusState>({
    loaded: false,
    channelEnabled: false,
    subscribed: false,
    permission: "unsupported",
    support: { supported: false, reason: "unsupported" },
  });

  useEffect(() => {
    let active = true;

    async function refresh() {
      const support = getBrowserPushSupport();
      const permission: NotificationPermission | "unsupported" =
        typeof Notification !== "undefined" ? Notification.permission : "unsupported";

      let channelEnabled = false;
      try {
        const res = await fetch("/api/push/subscribe");
        if (res.ok) {
          const data = (await res.json()) as { enabled?: boolean };
          channelEnabled = Boolean(data.enabled);
        }
      } catch {
        channelEnabled = false;
      }

      let subscribed = false;
      if (support.supported) {
        try {
          const sub = await getExistingBrowserSubscription();
          subscribed = Boolean(sub);
        } catch {
          subscribed = false;
        }
      }

      if (!active) return;
      setStatus({
        loaded: true,
        channelEnabled,
        subscribed,
        permission,
        support,
      });
    }

    void refresh();

    function handleStateChanged() {
      void refresh();
    }

    window.addEventListener(PUSH_STATE_CHANGED_EVENT, handleStateChanged);
    return () => {
      active = false;
      window.removeEventListener(PUSH_STATE_CHANGED_EVENT, handleStateChanged);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!isAdmin && (!status.loaded || !status.channelEnabled)) {
    return null;
  }

  async function handleEnable() {
    setBusy(true);
    setMessage(null);
    try {
      await subscribeBrowserToPush();
      setMessage({
        type: "success",
        text: "Notifications enabled on this device.",
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Could not enable notifications.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    setMessage(null);
    try {
      await unsubscribeBrowserFromPush();
      setMessage({
        type: "success",
        text: "Notifications disabled on this device.",
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Could not disable notifications.",
      });
    } finally {
      setBusy(false);
    }
  }

  const isBlocked =
    status.channelEnabled &&
    status.support.supported &&
    status.permission === "denied";

  const label = status.subscribed
    ? "Push notifications enabled"
    : !status.channelEnabled
    ? "Push notifications disabled by admin"
    : isBlocked
    ? "Push notifications blocked in browser"
    : "Enable push notifications";

  return (
    <div className="push-bell-wrap" ref={wrapRef}>
      <button
        type="button"
        id="btn-push-bell"
        className={`btn btn-ghost push-bell-btn${
          status.subscribed ? " active" : ""
        }`}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={label}
        onClick={() => {
          setOpen((prev) => !prev);
          setMessage(null);
        }}
      >
        {status.subscribed ? (
          <>
            <BellRing size={16} />
            <span className="push-bell-dot" aria-hidden="true" />
          </>
        ) : !status.channelEnabled || isBlocked ? (
          <BellOff size={16} />
        ) : (
          <Bell size={16} />
        )}
      </button>

      {open && (
        <div
          className="push-popover"
          role="dialog"
          aria-label="Push Notifications"
        >
          <div className="push-popover-header">
            <span className="push-popover-title">Notifications</span>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: 4 }}
              aria-label="Close notifications dialog"
              onClick={() => setOpen(false)}
            >
              <X size={14} />
            </button>
          </div>

          <div className="push-popover-body">
            {!status.loaded ? (
              <p className="push-popover-note">Checking notification status…</p>
            ) : !status.channelEnabled ? (
              <>
                <p className="push-popover-note">
                  Web Push notifications are currently turned off. Enable the
                  Web Push channel and set your VAPID contact subject in Admin
                  Settings first.
                </p>
                {isAdmin && (
                  <div className="push-popover-actions">
                    <Link
                      href="/admin"
                      className="btn btn-primary"
                      style={{ width: "100%", fontSize: 13 }}
                      onClick={() => setOpen(false)}
                    >
                      Open Admin Settings
                    </Link>
                  </div>
                )}
              </>
            ) : !status.support.supported ? (
              <p className="push-popover-note">
                {status.support.reason === "ios_install_required"
                  ? "On iPhone or iPad, tap Share → Add to Home Screen in Safari, then open Arrquest from your Home Screen to turn on notifications."
                  : status.support.reason === "insecure"
                  ? "Web Push requires an HTTPS connection. Open Arrquest via your HTTPS URL to enable notifications."
                  : "This browser doesn't support Web Push notifications."}
              </p>
            ) : isBlocked ? (
              <p className="push-popover-note">
                Notifications are blocked for this site in your browser
                settings. Allow notifications in site permissions and reload to
                subscribe.
              </p>
            ) : (
              <>
                <p className="push-popover-note">
                  {status.subscribed
                    ? "This device is subscribed to Arrquest alerts for request updates."
                    : "Get browser or phone alerts when your requests are approved, declined, or ready on Plex."}
                </p>
                <div className="push-popover-actions">
                  {status.subscribed ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ width: "100%", fontSize: 13 }}
                      disabled={busy}
                      onClick={handleDisable}
                    >
                      {busy ? (
                        <>
                          <Loader2 size={14} className="spin" /> Updating…
                        </>
                      ) : (
                        <>
                          <BellOff size={14} /> Disable on This Device
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ width: "100%", fontSize: 13 }}
                      disabled={busy}
                      onClick={handleEnable}
                    >
                      {busy ? (
                        <>
                          <Loader2 size={14} className="spin" /> Enabling…
                        </>
                      ) : (
                        <>
                          <Bell size={14} /> Enable on This Device
                        </>
                      )}
                    </button>
                  )}
                </div>
              </>
            )}

            {message && (
              <p
                className={`push-popover-msg ${
                  message.type === "success" ? "is-success" : "is-error"
                }`}
                role="status"
              >
                {message.text}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
