import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import {
  createMediaRequest,
  listMediaRequests,
  type RequestStatus,
} from "@/lib/requests/engine";

const CreateRequestSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  externalId: z.string().trim().min(1).max(64),
  tvdbId: z.string().trim().max(64).nullable().optional(),
  isAnime: z.boolean().optional(),
  title: z.string().trim().min(1).max(200),
  year: z.number().int().nullable().optional(),
  posterUrl: z.string().trim().url().nullable().optional(),
  seasons: z.array(z.number().int().positive()).optional(),
});

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const scope = req.nextUrl.searchParams.get("scope");
  const statusParam = req.nextUrl.searchParams.get("status") as RequestStatus | null;

  const isAllScope = scope === "all" && user.role === "admin";
  const requests = listMediaRequests({
    ...(isAllScope ? {} : { userId: user.id }),
    ...(statusParam ? { status: statusParam } : {}),
  });

  return NextResponse.json({ requests });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const created = await createMediaRequest({
      user,
      mediaType: parsed.data.mediaType,
      externalId: parsed.data.externalId,
      tvdbId: parsed.data.tvdbId,
      isAnime: parsed.data.isAnime,
      title: parsed.data.title,
      year: parsed.data.year,
      posterUrl: parsed.data.posterUrl,
      seasons: parsed.data.seasons,
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to submit request";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
