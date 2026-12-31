export type MediaType = "movie" | "tv" | "music" | "book" | "comic";

export type ServiceAdapterType =
  | "sonarr"
  | "radarr"
  | "lidarr"
  | "readarr"
  | "custom";

export interface ServiceConnectionRecord {
  id: number;
  name: string;
  adapter_type: ServiceAdapterType;
  media_type: MediaType;
  base_url: string;
  is_default: number;
  is_enabled: number;
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export interface AdapterCapabilities {
  qualityProfiles: Array<{ id: number; name: string }>;
  rootFolders: Array<{ id: number; path: string; freeSpaceBytes?: number }>;
  tags: Array<{ id: number; label: string }>;
}

export interface FulfillmentResult {
  externalServiceId: string;
  status: "processing" | "available";
  message?: string;
}

/**
 * Core contract implemented by Sonarr, Radarr, and future *arr adapters
 * (Lidarr, Readarr, Mylar3, etc.) so fulfillment stays decoupled from discovery.
 */
export interface FulfillmentAdapter {
  readonly adapterType: ServiceAdapterType;
  readonly mediaType: MediaType;

  testConnection(): Promise<{ ok: boolean; version?: string; error?: string }>;
  getCapabilities(): Promise<AdapterCapabilities>;
  submitRequest(input: {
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

export const ADAPTER_CATALOG: Record<
  ServiceAdapterType,
  {
    label: string;
    mediaType: MediaType;
    phase: "active" | "planned";
    description: string;
    defaultPort: number;
  }
> = {
  radarr: {
    label: "Radarr",
    mediaType: "movie",
    phase: "active",
    description: "Movie collection manager (v3 API)",
    defaultPort: 7878,
  },
  sonarr: {
    label: "Sonarr",
    mediaType: "tv",
    phase: "active",
    description: "TV series collection manager (v3 API)",
    defaultPort: 8989,
  },
  lidarr: {
    label: "Lidarr",
    mediaType: "music",
    phase: "planned",
    description: "Music artist & album manager (Phase 5)",
    defaultPort: 8686,
  },
  readarr: {
    label: "Readarr",
    mediaType: "book",
    phase: "planned",
    description: "Books & audiobooks manager (Phase 5)",
    defaultPort: 8787,
  },
  custom: {
    label: "Custom *arr",
    mediaType: "movie",
    phase: "planned",
    description: "Custom Servarr-compatible endpoint",
    defaultPort: 8080,
  },
};
