import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getPlexSyncStatus, syncPlexLibrary } from "@/lib/plex/sync";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  return NextResponse.json(getPlexSyncStatus());
}

export async function POST() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const result = await syncPlexLibrary();
    return NextResponse.json({
      ...result,
      ...getPlexSyncStatus(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Plex library sync failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
