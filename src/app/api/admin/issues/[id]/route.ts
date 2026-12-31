import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

const ResolveIssueSchema = z.object({
  status: z.enum(["open", "resolved"]),
  resolutionNote: z.string().trim().max(500).optional(),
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
  const issueId = Number(id);
  if (!Number.isInteger(issueId) || issueId <= 0) {
    return NextResponse.json({ error: "Invalid issue id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = ResolveIssueSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid issue update" }, { status: 400 });
  }

  const db = getDb();
  const res = db
    .prepare(
      `UPDATE media_issues
       SET status = ?,
           resolved_by_user_id = ?,
           resolution_note = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(
      parsed.data.status,
      parsed.data.status === "resolved" ? user.id : null,
      parsed.data.resolutionNote?.trim() || null,
      issueId
    );

  if (res.changes === 0) {
    return NextResponse.json({ error: "Issue not found" }, { status: 404 });
  }

  const updated = db
    .prepare(
      `SELECT i.*, u.username AS reporter_username, r.username AS resolver_username
       FROM media_issues i
       JOIN users u ON u.id = i.user_id
       LEFT JOIN users r ON r.id = i.resolved_by_user_id
       WHERE i.id = ?`
    )
    .get(issueId);

  return NextResponse.json({ issue: updated });
}
