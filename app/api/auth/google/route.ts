import { NextResponse, type NextRequest } from "next/server";
import { ATTEMPT_COOKIE, googleAuthUrl, googleConfig, googleRedirectUri, newAttempt } from "@/lib/auth/google";
import { safeNext } from "@/lib/auth/next";

export async function GET(request: NextRequest) {
  const config = googleConfig();
  if (!config) return NextResponse.redirect(new URL("/login?google=fallo", request.url));

  const attempt = newAttempt(safeNext(request.nextUrl.searchParams.get("next")));
  const response = NextResponse.redirect(googleAuthUrl(config, attempt, googleRedirectUri(request.nextUrl.origin)));
  // Lax, not Strict: the way back is a navigation that starts at accounts.google.com.
  response.cookies.set(ATTEMPT_COOKIE, JSON.stringify(attempt), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 600,
  });
  return response;
}
