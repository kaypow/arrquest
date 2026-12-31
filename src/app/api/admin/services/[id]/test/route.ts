import { NextRequest, NextResponse } from "next/server";
import {
  createAdapterFromConnection,
  parseServiceSettings,
  type ServiceConnectionRow,
} from "@/lib/adapters/factory";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return NextResponse.json({ error: "Invalid service id" }, { status: 400 });
  }

  const db = getDb();
  const conn = db
    .prepare("SELECT * FROM service_connections WHERE id = ?")
    .get(serviceId) as ServiceConnectionRow | undefined;

  if (!conn) {
    return NextResponse.json({ error: "Service not found" }, { status: 404 });
  }

  try {
    const adapter = createAdapterFromConnection(conn);
    const status = await adapter.testConnection();
    if (!status.ok) {
      return NextResponse.json(
        { ok: false, error: status.error || "Connection test failed" },
        { status: 502 }
      );
    }

    const capabilities = await adapter.getCapabilities();
    const existingSettings = parseServiceSettings(conn.settings_json);
    const mergedSettings = {
      ...existingSettings,
      version: status.version,
      lastTestedAt: new Date().toISOString(),
      qualityProfiles: capabilities.qualityProfiles,
      rootFolders: capabilities.rootFolders,
      tags: capabilities.tags,
      defaultQualityProfileId:
        existingSettings.defaultQualityProfileId ??
        capabilities.qualityProfiles[0]?.id,
      defaultRootFolderPath:
        existingSettings.defaultRootFolderPath ??
        capabilities.rootFolders[0]?.path,
    };

    db.prepare(
      `UPDATE service_connections
       SET settings_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(mergedSettings), serviceId);

    return NextResponse.json({
      ok: true,
      version: status.version,
      capabilities,
      settings: mergedSettings,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to test connection";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
