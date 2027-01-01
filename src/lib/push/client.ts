export const PUSH_STATE_CHANGED_EVENT = "arrquest:push-state-changed";

export type BrowserPushSupport =
  | { supported: true }
  | {
      supported: false;
      reason: "insecure" | "ios_install_required" | "unsupported";
    };

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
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

export function getBrowserPushSupport(): BrowserPushSupport {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { supported: false, reason: "unsupported" };
  }

  if (!window.isSecureContext) {
    return { supported: false, reason: "insecure" };
  }

  const ua = navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  if (
    isIOS &&
    !isStandalone &&
    (!("PushManager" in window) || !("Notification" in window))
  ) {
    return { supported: false, reason: "ios_install_required" };
  }

  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return { supported: false, reason: "unsupported" };
  }

  return { supported: true };
}

export async function getExistingBrowserSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }

  const reg =
    (await navigator.serviceWorker.getRegistration("/sw.js")) ??
    (await navigator.serviceWorker.getRegistration());
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

export async function subscribeBrowserToPush(): Promise<PushSubscription> {
  const support = getBrowserPushSupport();
  if (!support.supported) {
    if (support.reason === "insecure") {
      throw new Error("Web Push requires HTTPS.");
    }
    if (support.reason === "ios_install_required") {
      throw new Error(
        "On iPhone/iPad, tap Share → Add to Home Screen first, then open Arrquest from your Home Screen."
      );
    }
    throw new Error("Web Push is not supported in this browser.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Browser notification permission was denied.");
  }

  const keyRes = await fetch("/api/push/subscribe");
  const keyData = (await keyRes.json().catch(() => ({}))) as {
    vapidPublicKey?: string;
    error?: string;
  };
  if (!keyRes.ok || !keyData.vapidPublicKey) {
    throw new Error(keyData.error || "Failed to load push configuration.");
  }

  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;

  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.vapidPublicKey),
    }));

  const saveRes = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
  });
  if (!saveRes.ok) {
    throw new Error("Failed to save push subscription.");
  }

  window.dispatchEvent(new Event(PUSH_STATE_CHANGED_EVENT));
  return sub;
}

export async function unsubscribeBrowserFromPush(): Promise<void> {
  const sub = await getExistingBrowserSubscription();
  if (sub) {
    const res = await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
    if (!res.ok) {
      throw new Error("Failed to remove push subscription.");
    }
    await sub.unsubscribe();
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PUSH_STATE_CHANGED_EVENT));
  }
}
