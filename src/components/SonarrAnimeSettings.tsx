"use client";

import { useState } from "react";
import { Save } from "lucide-react";
import type { StoredServiceSettings } from "@/lib/adapters/factory";

interface SonarrAnimeSettingsProps {
  serviceId: number;
  serviceName: string;
  settingsJson: string;
  onSaved: (nextSettingsJson: string) => void;
  onFlash: (type: "success" | "error", text: string) => void;
}

function parseSettings(raw: string): StoredServiceSettings {
  try {
    return (JSON.parse(raw) || {}) as StoredServiceSettings;
  } catch {
    return {};
  }
}

export function SonarrAnimeSettings({
  serviceId,
  serviceName,
  settingsJson,
  onSaved,
  onFlash,
}: SonarrAnimeSettingsProps) {
  const parsed = parseSettings(settingsJson);
  const profiles = parsed.qualityProfiles || [];
  const folders = parsed.rootFolders || [];
  const tags = parsed.tags || [];

  const [animeRootFolderPath, setAnimeRootFolderPath] = useState(
    parsed.animeRootFolderPath || ""
  );
  const [animeQualityProfileId, setAnimeQualityProfileId] = useState<string>(
    parsed.animeQualityProfileId ? String(parsed.animeQualityProfileId) : ""
  );
  const [animeTagId, setAnimeTagId] = useState<string>(
    parsed.animeTagIds?.[0] ? String(parsed.animeTagIds[0]) : ""
  );
  const [saving, setSaving] = useState(false);

  if (profiles.length === 0 && folders.length === 0) {
    return (
      <div
        style={{
          marginTop: 12,
          paddingTop: 12,
          borderTop: "1px solid var(--border-subtle)",
          fontSize: 12,
          color: "var(--text-muted)",
        }}
      >
        Click <strong>Test &amp; Sync Profiles</strong> above to configure
        single-Sonarr Anime routing (Anime Root Folder, Quality Profile, and
        Tag).
      </div>
    );
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/services/${serviceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animeRootFolderPath: animeRootFolderPath || null,
          animeQualityProfileId: animeQualityProfileId
            ? Number(animeQualityProfileId)
            : null,
          animeTagIds: animeTagId ? [Number(animeTagId)] : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save anime routing");
      onSaved(JSON.stringify(data.settings));
      onFlash("success", `Saved Anime routing settings for ${serviceName}.`);
    } catch (err) {
      onFlash("error", err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        marginTop: 14,
        paddingTop: 14,
        borderTop: "1px solid var(--border-subtle)",
        width: "100%",
      }}
    >
      <div
        style={{
          fontSize: 13,
          fontWeight: 600,
          marginBottom: 10,
          color: "var(--accent)",
        }}
      >
        Single-Sonarr Anime Routing (auto-sets seriesType: anime)
      </div>

      <div className="form-grid">
        <div className="field">
          <label>Anime Root Folder</label>
          <select
            className="select"
            value={animeRootFolderPath}
            onChange={(e) => setAnimeRootFolderPath(e.target.value)}
          >
            <option value="">Use Default TV Folder</option>
            {folders.map((f) => (
              <option key={f.id} value={f.path}>
                {f.path}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Anime Quality Profile</label>
          <select
            className="select"
            value={animeQualityProfileId}
            onChange={(e) => setAnimeQualityProfileId(e.target.value)}
          >
            <option value="">Use Default TV Profile</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Anime Tag (optional)</label>
          <select
            className="select"
            value={animeTagId}
            onChange={(e) => setAnimeTagId(e.target.value)}
          >
            <option value="">No Tag</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={saving}
          onClick={handleSave}
        >
          <Save size={14} />
          <span>{saving ? "Saving…" : "Save Anime Routing"}</span>
        </button>
      </div>
    </div>
  );
}
