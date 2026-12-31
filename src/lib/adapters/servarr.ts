import type {
  AdapterCapabilities,
  FulfillmentAdapter,
  FulfillmentResult,
  MediaType,
  ServiceAdapterType,
} from "./types";

export interface ServarrConfig {
  baseUrl: string;
  apiKey: string;
  defaultQualityProfileId?: number;
  defaultRootFolderPath?: string;
}

/**
 * Shared base client for Servarr-family *arr services (Radarr, Sonarr,
 * Lidarr, Readarr). Encapsulates X-Api-Key auth, system status tests,
 * and quality profile / root folder / tag discovery.
 */
export abstract class ServarrBaseAdapter implements FulfillmentAdapter {
  abstract readonly adapterType: ServiceAdapterType;
  abstract readonly mediaType: MediaType;
  protected readonly apiVersion: "v1" | "v3" = "v3";
  protected readonly baseUrl: string;
  protected readonly apiKey: string;
  protected readonly defaultQualityProfileId?: number;
  protected readonly defaultRootFolderPath?: string;

  constructor(config: ServarrConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.defaultQualityProfileId = config.defaultQualityProfileId;
    this.defaultRootFolderPath = config.defaultRootFolderPath;
  }

  protected async request<T>(
    path: string,
    init: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}/api/${this.apiVersion}${path}`;
    const res = await fetch(url, {
      ...init,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Api-Key": this.apiKey,
        ...(init.headers || {}),
      },
      cache: "no-store",
    });

    if (!res.ok) {
      let detail = "";
      try {
        const errBody = await res.json();
        if (Array.isArray(errBody) && errBody[0]?.errorMessage) {
          detail = `: ${errBody[0].errorMessage}`;
        } else if (errBody?.message) {
          detail = `: ${errBody.message}`;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(
        `${this.adapterType} API error (${res.status}) on ${path}${detail}`
      );
    }

    if (res.status === 204) {
      return undefined as T;
    }

    return (await res.json()) as T;
  }

  async testConnection(): Promise<{
    ok: boolean;
    version?: string;
    error?: string;
  }> {
    try {
      const data = await this.request<{ version?: string; appName?: string }>(
        "/system/status"
      );
      return { ok: true, version: data.version };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : "Failed to reach service",
      };
    }
  }

  async getCapabilities(): Promise<AdapterCapabilities> {
    const [profiles, folders, tags] = await Promise.all([
      this.request<Array<{ id: number; name: string }>>("/qualityprofile"),
      this.request<Array<{ id: number; path: string; freeSpace?: number }>>(
        "/rootfolder"
      ),
      this.request<Array<{ id: number; label: string }>>("/tag"),
    ]);

    return {
      qualityProfiles: profiles.map((p) => ({ id: p.id, name: p.name })),
      rootFolders: folders.map((f) => ({
        id: f.id,
        path: f.path,
        freeSpaceBytes: f.freeSpace,
      })),
      tags: tags.map((t) => ({ id: t.id, label: t.label })),
    };
  }

  protected async resolveDefaults(override?: {
    qualityProfileId?: number;
    rootFolderPath?: string;
  }): Promise<{ qualityProfileId: number; rootFolderPath: string }> {
    let qualityProfileId =
      override?.qualityProfileId ?? this.defaultQualityProfileId;
    let rootFolderPath = override?.rootFolderPath ?? this.defaultRootFolderPath;

    if (!qualityProfileId || !rootFolderPath) {
      const caps = await this.getCapabilities();
      if (!qualityProfileId) {
        if (caps.qualityProfiles.length === 0) {
          throw new Error(`No quality profiles configured in ${this.adapterType}`);
        }
        qualityProfileId = caps.qualityProfiles[0].id;
      }
      if (!rootFolderPath) {
        if (caps.rootFolders.length === 0) {
          throw new Error(`No root folders configured in ${this.adapterType}`);
        }
        rootFolderPath = caps.rootFolders[0].path;
      }
    }

    return { qualityProfileId, rootFolderPath };
  }

  abstract submitRequest(input: {
    externalId: string;
    tvdbId?: string | null;
    title: string;
    seasons?: number[];
    isAnime?: boolean;
    tags?: number[];
    qualityProfileId?: number;
    rootFolderPath?: string;
  }): Promise<FulfillmentResult>;
}
