import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { ATTEMPT_COOKIE, googleConfig, googleRedirectUri, readAttempt, verifiedEmail } from "@/lib/auth/google";
import { safeNext } from "@/lib/auth/next";
import { createSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const config = googleConfig();
  const attempt = readAttempt(request.cookies.get(ATTEMPT_COOKIE)?.value);

  const finish = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    response.cookies.set(ATTEMPT_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return response;
  };

  if (!config) return finish("/login?google=fallo");
  if (!attempt || params.get("state") !== attempt.state) return finish("/login?google=caducado");
  if (params.get("error") === "access_denied") return finish("/login?google=cancelado");
  const code = params.get("code");
  if (!code) return finish("/login?google=fallo");

  try {
    const email = await verifiedEmail(config, attempt, code, googleRedirectUri(request.nextUrl.origin));
    const username = email && config.users.get(email);
    if (!username) return finish("/login?google=sin-cuenta");
    const [user] = await getDb().select().from(users).where(eq(users.username, username));
    if (!user) return finish("/login?google=sin-cuenta");
    await createSession({ userId: user.id, username: user.username });
    return finish(safeNext(attempt.next));
  } catch (error) {
    console.error("Entrar con Google:", error);
    return finish("/login?google=fallo");
  }
}
