import { NextRequest, NextResponse } from "next/server";
import { revokeSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { isRequestHttps } from "@/lib/config";

export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    revokeSessionToken(token);
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isRequestHttps(req.headers),
    path: "/",
    expires: new Date(0),
  });
  return response;
}
