import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ADAPTER_CATALOG, type ServiceConnectionRecord } from "@/lib/adapters/types";
import { getCurrentUser } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto";
import { getDb } from "@/lib/db";

const CreateServiceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  adapterType: z.enum(["sonarr", "radarr", "lidarr", "readarr", "custom"]),
  baseUrl: z.string().trim().url(),
  apiKey: z.string().trim().min(4).max(256),
  isDefault: z.boolean().default(true),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, name, adapter_type, media_type, base_url, is_default, is_enabled, settings_json, created_at, updated_at
       FROM service_connections
       ORDER BY media_type ASC, is_default DESC, name ASC`
    )
    .all() as ServiceConnectionRecord[];

  return NextResponse.json({
    services: rows.map((row) => ({
      ...row,
      is_default: Boolean(row.is_default),
      is_enabled: Boolean(row.is_enabled),
    })),
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateServiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid service configuration", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { name, adapterType, baseUrl, apiKey, isDefault } = parsed.data;
  const mediaType = ADAPTER_CATALOG[adapterType].mediaType;
  const normalizedUrl = baseUrl.replace(/\/+$/, "");
  const db = getDb();

  const insert = db.transaction(() => {
    if (isDefault) {
      db.prepare(
        "UPDATE service_connections SET is_default = 0 WHERE media_type = ?"
      ).run(mediaType);
    }

    const result = db
      .prepare(
        `INSERT INTO service_connections (name, adapter_type, media_type, base_url, api_key_enc, is_default, is_enabled)
         VALUES (?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        name,
        adapterType,
        mediaType,
        normalizedUrl,
        encryptSecret(apiKey),
        isDefault ? 1 : 0
      );

    return db
      .prepare(
        `SELECT id, name, adapter_type, media_type, base_url, is_default, is_enabled, settings_json, created_at, updated_at
         FROM service_connections WHERE id = ?`
      )
      .get(result.lastInsertRowid) as ServiceConnectionRecord;
  });

  const created = insert();
  return NextResponse.json(
    {
      service: {
        ...created,
        is_default: Boolean(created.is_default),
        is_enabled: Boolean(created.is_enabled),
      },
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const idParam = req.nextUrl.searchParams.get("id");
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid service id" }, { status: 400 });
  }

  const db = getDb();
  const result = db
    .prepare("DELETE FROM service_connections WHERE id = ?")
    .run(id);

  if (result.changes === 0) {
    return NextResponse.json({ error: "Service not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
