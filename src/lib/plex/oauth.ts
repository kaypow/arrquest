import { APP_VERSION } from "@/lib/version";

const PLEX_PRODUCT = "Arrquest";
const PLEX_VERSION = APP_VERSION;

export interface PlexPinResponse {
  id: number;
  code: string;
  authToken: string | null;
  expiresAt: string;
}

export interface PlexUserProfile {
  id: string;
  username: string;
  email: string | null;
  thumb: string | null;
}

export interface PlexResource {
  name: string;
  clientIdentifier: string;
  provides: string;
  owned: boolean;
  connections: Array<{
    uri: string;
    local: boolean;
    relay: boolean;
  }>;
}

function buildPlexHeaders(clientIdentifier: string, authToken?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Plex-Product": PLEX_PRODUCT,
    "X-Plex-Version": PLEX_VERSION,
    "X-Plex-Client-Identifier": clientIdentifier,
    "X-Plex-Platform": "Web",
    "X-Plex-Device": "Browser",
  };
  if (authToken) {
    headers["X-Plex-Token"] = authToken;
  }
  return headers;
}

export async function createPlexPin(
  clientIdentifier: string
): Promise<{ id: number; code: string; expiresAt: string }> {
  const res = await fetch("https://plex.tv/api/v2/pins?strong=true", {
    method: "POST",
    headers: buildPlexHeaders(clientIdentifier),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Plex PIN creation failed (${res.status})`);
  }

  const data = (await res.json()) as PlexPinResponse;
  return {
    id: data.id,
    code: data.code,
    expiresAt: data.expiresAt,
  };
}

export function buildPlexAuthUrl(params: {
  clientIdentifier: string;
  code: string;
  forwardUrl?: string;
}): string {
  const query = new URLSearchParams({
    clientID: params.clientIdentifier,
    code: params.code,
    "context[device][product]": PLEX_PRODUCT,
  });
  if (params.forwardUrl) {
    query.set("forwardUrl", params.forwardUrl);
  }
  return `https://app.plex.tv/auth#?${query.toString()}`;
}

export async function checkPlexPin(
  clientIdentifier: string,
  pinId: number
): Promise<PlexPinResponse> {
  const res = await fetch(`https://plex.tv/api/v2/pins/${pinId}`, {
    method: "GET",
    headers: buildPlexHeaders(clientIdentifier),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Plex PIN poll failed (${res.status})`);
  }

  return (await res.json()) as PlexPinResponse;
}

export async function getPlexUser(
  clientIdentifier: string,
  authToken: string
): Promise<PlexUserProfile> {
  const res = await fetch("https://plex.tv/api/v2/user", {
    method: "GET",
    headers: buildPlexHeaders(clientIdentifier, authToken),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch Plex user profile (${res.status})`);
  }

  const data = (await res.json()) as {
    id: number | string;
    username?: string;
    title?: string;
    email?: string;
    thumb?: string;
  };

  return {
    id: String(data.id),
    username: data.username || data.title || `plex-${data.id}`,
    email: data.email || null,
    thumb: data.thumb || null,
  };
}

export async function getPlexServers(
  clientIdentifier: string,
  authToken: string
): Promise<PlexResource[]> {
  const res = await fetch(
    "https://plex.tv/api/v2/resources?includeHttps=1&includeRelay=1",
    {
      method: "GET",
      headers: buildPlexHeaders(clientIdentifier, authToken),
      cache: "no-store",
    }
  );

  if (!res.ok) {
    throw new Error(`Failed to fetch Plex servers (${res.status})`);
  }

  const resources = (await res.json()) as PlexResource[];
  return resources.filter((r) => r.provides?.split(",").includes("server"));
}

/**
 * Verifies that the authenticated Plex user has access to the configured
 * Plex Media Server (identified by its machine/clientIdentifier).
 */
export async function verifyPlexServerAccess(
  clientIdentifier: string,
  userAuthToken: string,
  targetMachineId: string
): Promise<boolean> {
  if (!targetMachineId.trim()) {
    return true;
  }
  const servers = await getPlexServers(clientIdentifier, userAuthToken);
  return servers.some((server) => server.clientIdentifier === targetMachineId);
}
