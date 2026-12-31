import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildSessionCookieOptions,
  createSession,
  upsertPlexUser,
} from "@/lib/auth/session";
import { isDevAuthEnabled, isRequestHttps } from "@/lib/config";
import { getDb } from "@/lib/db";

const DevLoginSchema = z.object({
  username: z.string().trim().min(1).max(40).default("dev-admin"),
  asAdmin: z.boolean().optional(),
});

/**
 * Local development helper route (disabled in production unless explicitly
 * enabled via ARRQUEST_DEV_AUTH=true in non-production NODE_ENV).
 */
export async function POST(req: NextRequest) {
  if (!isDevAuthEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = DevLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const db = getDb();
  const slug = parsed.data.username.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const user = upsertPlexUser(
    {
      plexId: `dev-${slug || "user"}`,
      username: parsed.data.username,
      email: `${slug || "user"}@local.dev`,
      avatarUrl: null,
    },
    db
  );

  if (parsed.data.asAdmin && user.role !== "admin") {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
  }

  const session = createSession(user.id, db);
  const cookieOpts = buildSessionCookieOptions(
    session.expiresAt,
    isRequestHttps(req.headers),
    true
  );
  const response = NextResponse.json({
    authenticated: true,
    user: { id: user.id, username: user.username, role: parsed.data.asAdmin ? "admin" : user.role },
  });
  response.cookies.set(cookieOpts.name, session.token, cookieOpts);
  return response;
}
