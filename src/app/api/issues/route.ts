import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

const CreateIssueSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  externalId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(200),
  issueType: z.enum(["audio", "video", "subtitles", "wrong_media", "other"]),
  description: z.string().trim().min(4).max(1000),
});

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const scope = req.nextUrl.searchParams.get("scope");
  const isAll = scope === "all" && user.role === "admin";
  const db = getDb();

  const rows = db
    .prepare(
      `SELECT i.*, u.username AS reporter_username, r.username AS resolver_username
       FROM media_issues i
       JOIN users u ON u.id = i.user_id
       LEFT JOIN users r ON r.id = i.resolved_by_user_id
       ${isAll ? "" : "WHERE i.user_id = ?"}
       ORDER BY CASE WHEN i.status = 'open' THEN 0 ELSE 1 END, i.created_at DESC`
    )
    .all(...(isAll ? [] : [user.id]));

  return NextResponse.json({ issues: rows });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateIssueSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please select an issue type and describe the problem." },
      { status: 400 }
    );
  }

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO media_issues (user_id, media_type, external_id, title, issue_type, description)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      user.id,
      parsed.data.mediaType,
      parsed.data.externalId,
      parsed.data.title,
      parsed.data.issueType,
      parsed.data.description
    );

  const issue = db
    .prepare(
      `SELECT i.*, u.username AS reporter_username
       FROM media_issues i
       JOIN users u ON u.id = i.user_id
       WHERE i.id = ?`
    )
    .get(result.lastInsertRowid);

  void dispatchNotification(
    {
      event: "issue_reported",
      title: `Issue reported: ${parsed.data.title}`,
      message: `${user.username} reported a ${parsed.data.issueType} issue on "${parsed.data.title}": ${parsed.data.description}`,
      mediaTitle: parsed.data.title,
      urlPath: "/admin",
    },
    db
  );

  return NextResponse.json({ issue }, { status: 201 });
}
