import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto";
import { getDb, getSetting, setSetting } from "@/lib/db";
import { normalizeGlobalApprovalMode } from "@/lib/permissions";

const UpdateSettingsSchema = z.object({
  approvalMode: z.enum(["manual", "auto"]).optional(),
  plexServerUrl: z.string().trim().max(500).optional(),
  plexMachineId: z.string().trim().max(200).optional(),
  plexServerName: z.string().trim().max(200).optional(),
  tmdbApiKey: z.string().trim().max(256).optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const db = getDb();
  return NextResponse.json({
    approvalMode: normalizeGlobalApprovalMode(getSetting("approval_mode", db)),
    plexServerUrl: getSetting("plex_server_url", db) || "",
    plexMachineId: getSetting("plex_machine_id", db) || "",
    plexServerName: getSetting("plex_server_name", db) || "",
    hasTmdbApiKey: Boolean(getSetting("tmdb_api_key_enc", db)),
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid settings payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const data = parsed.data;

  if (data.approvalMode !== undefined) {
    setSetting("approval_mode", data.approvalMode, db);
  }
  if (data.plexServerUrl !== undefined) {
    setSetting("plex_server_url", data.plexServerUrl, db);
  }
  if (data.plexMachineId !== undefined) {
    setSetting("plex_machine_id", data.plexMachineId, db);
  }
  if (data.plexServerName !== undefined) {
    setSetting("plex_server_name", data.plexServerName, db);
  }
  if (data.tmdbApiKey !== undefined && data.tmdbApiKey.length > 0) {
    setSetting("tmdb_api_key_enc", encryptSecret(data.tmdbApiKey), db);
  }

  return NextResponse.json({
    approvalMode: normalizeGlobalApprovalMode(getSetting("approval_mode", db)),
    plexServerUrl: getSetting("plex_server_url", db) || "",
    plexMachineId: getSetting("plex_machine_id", db) || "",
    plexServerName: getSetting("plex_server_name", db) || "",
    hasTmdbApiKey: Boolean(getSetting("tmdb_api_key_enc", db)),
  });
}
