import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getRequestById } from "@/lib/requests/engine";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { id } = await context.params;
  const requestId = Number(id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return NextResponse.json({ error: "Invalid request id" }, { status: 400 });
  }

  const existing = getRequestById(requestId);
  if (!existing) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  const isOwner = existing.user_id === user.id;
  const isAdmin = user.role === "admin";

  if (!isAdmin && (!isOwner || existing.status !== "pending")) {
    return NextResponse.json(
      { error: "Only pending requests can be canceled by the requester." },
      { status: 403 }
    );
  }

  const db = getDb();
  db.prepare("DELETE FROM media_requests WHERE id = ?").run(requestId);
  return NextResponse.json({ ok: true });
}
