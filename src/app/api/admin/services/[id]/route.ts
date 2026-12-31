import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  parseServiceSettings,
  type ServiceConnectionRow,
} from "@/lib/adapters/factory";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

const UpdateServiceSettingsSchema = z.object({
  defaultQualityProfileId: z.number().int().positive().nullable().optional(),
  defaultRootFolderPath: z.string().trim().nullable().optional(),
  animeQualityProfileId: z.number().int().positive().nullable().optional(),
  animeRootFolderPath: z.string().trim().nullable().optional(),
  animeTagIds: z.array(z.number().int().positive()).optional(),
});

export async function PATCH(
  req: NextRequest,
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

  const body = await req.json().catch(() => null);
  const parsed = UpdateServiceSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid service settings", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const conn = db
    .prepare("SELECT * FROM service_connections WHERE id = ?")
    .get(serviceId) as ServiceConnectionRow | undefined;

  if (!conn) {
    return NextResponse.json({ error: "Service not found" }, { status: 404 });
  }

  const existing = parseServiceSettings(conn.settings_json);
  const nextSettings = {
    ...existing,
    ...(parsed.data.defaultQualityProfileId !== undefined
      ? {
          defaultQualityProfileId:
            parsed.data.defaultQualityProfileId ?? undefined,
        }
      : {}),
    ...(parsed.data.defaultRootFolderPath !== undefined
      ? {
          defaultRootFolderPath:
            parsed.data.defaultRootFolderPath || undefined,
        }
      : {}),
    ...(parsed.data.animeQualityProfileId !== undefined
      ? {
          animeQualityProfileId:
            parsed.data.animeQualityProfileId ?? undefined,
        }
      : {}),
    ...(parsed.data.animeRootFolderPath !== undefined
      ? {
          animeRootFolderPath: parsed.data.animeRootFolderPath || undefined,
        }
      : {}),
    ...(parsed.data.animeTagIds !== undefined
      ? { animeTagIds: parsed.data.animeTagIds }
      : {}),
  };

  db.prepare(
    `UPDATE service_connections
     SET settings_json = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(JSON.stringify(nextSettings), serviceId);

  return NextResponse.json({ settings: nextSettings });
}
