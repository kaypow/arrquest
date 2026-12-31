import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { declineRequest } from "@/lib/requests/engine";

const DeclineSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const requestId = Number(id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return NextResponse.json({ error: "Invalid request id" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = DeclineSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid decline payload" }, { status: 400 });
  }

  try {
    const updated = declineRequest({
      requestId,
      adminUserId: user.id,
      note: parsed.data.note,
    });
    return NextResponse.json({ request: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to decline request";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
