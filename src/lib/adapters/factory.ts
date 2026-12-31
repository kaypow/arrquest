import { decryptSecret } from "@/lib/crypto";
import { RadarrAdapter } from "./radarr";
import { SonarrAdapter } from "./sonarr";
import type { FulfillmentAdapter, ServiceAdapterType } from "./types";

export interface ServiceConnectionRow {
  id: number;
  name: string;
  adapter_type: ServiceAdapterType;
  media_type: string;
  base_url: string;
  api_key_enc: string;
  is_default: number;
  is_enabled: number;
  settings_json: string;
}

export interface StoredServiceSettings {
  defaultQualityProfileId?: number;
  defaultRootFolderPath?: string;
  animeQualityProfileId?: number;
  animeRootFolderPath?: string;
  animeTagIds?: number[];
  lastTestedAt?: string;
  version?: string;
  qualityProfiles?: Array<{ id: number; name: string }>;
  rootFolders?: Array<{ id: number; path: string; freeSpaceBytes?: number }>;
  tags?: Array<{ id: number; label: string }>;
}

export function parseServiceSettings(raw: string): StoredServiceSettings {
  try {
    return (JSON.parse(raw) || {}) as StoredServiceSettings;
  } catch {
    return {};
  }
}

export function createAdapterFromConnection(
  conn: ServiceConnectionRow
): FulfillmentAdapter {
  const apiKey = decryptSecret(conn.api_key_enc);
  const settings = parseServiceSettings(conn.settings_json);

  const baseConfig = {
    baseUrl: conn.base_url,
    apiKey,
    defaultQualityProfileId: settings.defaultQualityProfileId,
    defaultRootFolderPath: settings.defaultRootFolderPath,
  };

  switch (conn.adapter_type) {
    case "radarr":
      return new RadarrAdapter(baseConfig);
    case "sonarr":
      return new SonarrAdapter({
        ...baseConfig,
        animeQualityProfileId: settings.animeQualityProfileId,
        animeRootFolderPath: settings.animeRootFolderPath,
        animeTagIds: settings.animeTagIds,
      });
    default:
      throw new Error(
        `Adapter "${conn.adapter_type}" is registered for Phase 5 and not yet implemented.`
      );
  }
}
