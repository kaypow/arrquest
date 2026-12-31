import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, type UserRecord } from "@/lib/auth/session";
import { getDb, getSetting } from "@/lib/db";
import {
  normalizeGlobalApprovalMode,
  resolveEffectiveApprovalMode,
} from "@/lib/permissions";

const UpdateUserSchema = z.object({
  userId: z.number().int().positive(),
  role: z.enum(["admin", "user"]).optional(),
  approvalOverride: z.enum(["inherit", "auto", "manual"]).optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const db = getDb();
  const globalMode = normalizeGlobalApprovalMode(getSetting("approval_mode", db));
  const users = db
    .prepare("SELECT * FROM users ORDER BY created_at ASC")
    .all() as UserRecord[];

  return NextResponse.json({
    globalMode,
    users: users.map((u) => ({
      ...u,
      is_active: Boolean(u.is_active),
      effective_approval_mode: resolveEffectiveApprovalMode({
        role: u.role,
        userOverride: u.approval_override,
        globalMode,
      }),
    })),
  });
}

export async function PATCH(req: NextRequest) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid user update payload" },
      { status: 400 }
    );
  }

  const { userId, role, approvalOverride, isActive } = parsed.data;
  const db = getDb();

  const target = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(userId) as UserRecord | undefined;
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Prevent locking out the last active admin
  if (
    target.id === currentUser.id &&
    (role === "user" || isActive === false)
  ) {
    return NextResponse.json(
      { error: "You cannot demote or disable your own admin account." },
      { status: 400 }
    );
  }

  const nextRole = role ?? target.role;
  const nextOverride = approvalOverride ?? target.approval_override;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : target.is_active;

  db.prepare(
    `UPDATE users
     SET role = ?, approval_override = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextRole, nextOverride, nextActive, userId);

  const globalMode = normalizeGlobalApprovalMode(getSetting("approval_mode", db));
  const updated = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(userId) as UserRecord;

  return NextResponse.json({
    user: {
      ...updated,
      is_active: Boolean(updated.is_active),
      effective_approval_mode: resolveEffectiveApprovalMode({
        role: updated.role,
        userOverride: updated.approval_override,
        globalMode,
      }),
    },
  });
}
