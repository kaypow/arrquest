import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { approveAndFulfillRequest } from "@/lib/requests/engine";

const ApproveSchema = z.object({
  serviceId: z.number().int().positive().optional(),
  qualityProfileId: z.number().int().positive().optional(),
  rootFolderPath: z.string().trim().min(1).optional(),
  isAnime: z.boolean().optional(),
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
  const parsed = ApproveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid approval options" }, { status: 400 });
  }

  try {
    const updated = await approveAndFulfillRequest({
      requestId,
      adminUserId: user.id,
      serviceId: parsed.data.serviceId,
      qualityProfileId: parsed.data.qualityProfileId,
      rootFolderPath: parsed.data.rootFolderPath,
      isAnime: parsed.data.isAnime,
      note: parsed.data.note,
    });
    return NextResponse.json({ request: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to approve request";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
