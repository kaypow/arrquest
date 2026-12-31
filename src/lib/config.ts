import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Resolves the persistent config directory (defaults to ./config locally,
 * or /config inside the Synology/Docker container).
 */
export function getConfigDir(): string {
  const dir = process.env.CONFIG_DIR || path.join(process.cwd(), "config");
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  return dir;
}

export function getDbPath(): string {
  if (process.env.DATABASE_PATH) {
    const parent = path.dirname(process.env.DATABASE_PATH);
    if (
      process.env.DATABASE_PATH !== ":memory:" &&
      !fs.existsSync(/*turbopackIgnore: true*/ parent)
    ) {
      fs.mkdirSync(/*turbopackIgnore: true*/ parent, { recursive: true });
    }
    return process.env.DATABASE_PATH;
  }
  return path.join(getConfigDir(), "arrquest.db");
}

let cachedSecret: Buffer | null = null;

/**
 * Returns a 32-byte key for encrypting service API keys & tokens at rest.
 * Uses APP_SECRET if set, otherwise generates and persists a random key in
 * <CONFIG_DIR>/.secret so Synology users don't have to manage secrets manually.
 */
export function getEncryptionKey(): Buffer {
  if (cachedSecret) return cachedSecret;

  const envSecret = process.env.APP_SECRET?.trim();
  if (envSecret) {
    cachedSecret = crypto.createHash("sha256").update(envSecret).digest();
    return cachedSecret;
  }

  const secretFile = path.join(getConfigDir(), ".secret");
  if (fs.existsSync(/*turbopackIgnore: true*/ secretFile)) {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ secretFile, "utf8").trim();
    if (raw.length >= 32) {
      cachedSecret = crypto.createHash("sha256").update(raw).digest();
      return cachedSecret;
    }
  }

  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(/*turbopackIgnore: true*/ secretFile, generated, { mode: 0o600 });
  cachedSecret = crypto.createHash("sha256").update(generated).digest();
  return cachedSecret;
}

/**
 * Resolves the external public origin, honoring Synology Reverse Proxy
 * X-Forwarded-Proto and X-Forwarded-Host headers.
 */
export function getRequestOrigin(headers: Headers): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  const forwardedProto = headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const forwardedHost = headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedPort = headers
    .get("x-forwarded-port")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || headers.get("host") || "localhost:3000";
  const isLocalHost =
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.startsWith("0.0.0.0");
  const proto = forwardedProto || (isLocalHost ? "http" : "https");

  const hasPort = host.startsWith("[")
    ? /\]:\d+$/.test(host)
    : /:\d+$/.test(host);
  const isValidPort =
    forwardedPort !== undefined && /^\d+$/.test(forwardedPort);
  const isDefaultPort =
    (proto === "https" && forwardedPort === "443") ||
    (proto === "http" && forwardedPort === "80");

  const hostWithPort =
    isValidPort && !hasPort && !isDefaultPort
      ? `${host}:${forwardedPort}`
      : host;

  return `${proto}://${hostWithPort}`;
}

export function isRequestHttps(headers: Headers): boolean {
  return getRequestOrigin(headers).startsWith("https://");
}

export function isDevAuthEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.ARRQUEST_DEV_AUTH === "true"
  );
}
