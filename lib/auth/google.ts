import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

/**
 * "Continue with Google" for accounts that already exist. It never creates
 * one: every run spends the Claude API, so GOOGLE_USERS says which Google
 * address opens which account ("someone@gmail.com=username, other@…=…").
 */

export const ATTEMPT_COOKIE = "google_attempt";

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  users: Map<string, string>;
}

export interface GoogleAttempt {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
}

type Env = Record<string, string | undefined>;

/** The three variables, or null: without all of them the button is not shown. */
export function googleConfig(env: Env = process.env): GoogleConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const users = new Map(
    (env.GOOGLE_USERS ?? "")
      .split(",")
      .map((pair) => pair.split("=").map((part) => part.trim()))
      .filter(([email, username]) => email && username)
      .map(([email, username]) => [email.toLowerCase(), username]),
  );
  return clientId && clientSecret && users.size > 0 ? { clientId, clientSecret, users } : null;
}

export const googleRedirectUri = (origin: string) => `${origin}/api/auth/google/callback`;

const random = () => randomBytes(32).toString("base64url");

export function newAttempt(next: string): GoogleAttempt {
  return { state: random(), nonce: random(), verifier: random(), next };
}

export function readAttempt(cookie: string | undefined): GoogleAttempt | null {
  try {
    const value = JSON.parse(cookie ?? "") as Partial<Record<keyof GoogleAttempt, unknown>>;
    const { state, nonce, verifier, next } = value;
    return [state, nonce, verifier, next].every((part) => typeof part === "string" && part)
      ? (value as GoogleAttempt)
      : null;
  } catch {
    return null;
  }
}

export function googleAuthUrl(config: GoogleConfig, attempt: GoogleAttempt, redirectUri: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

let googleKeys: JWTVerifyGetKey | undefined;

/** Swaps the code for Google's signed identity and returns the address it vouches for, or null if it does not. */
export async function verifiedEmail(
  config: GoogleConfig,
  attempt: GoogleAttempt,
  code: string,
  redirectUri: string,
  keys: JWTVerifyGetKey = (googleKeys ??= createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))),
): Promise<string | null> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: attempt.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Google ha rechazado el código (${response.status})`);
  const { id_token: idToken } = (await response.json()) as { id_token?: string };
  const { payload } = await jwtVerify(idToken ?? "", keys, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: config.clientId,
    algorithms: ["RS256"],
  });
  if (payload.nonce !== attempt.nonce) throw new Error("El nonce de Google no coincide");
  return payload.email_verified === true && typeof payload.email === "string" ? payload.email.toLowerCase() : null;
}

const MESSAGES = new Map([
  ["cancelado", "Has cancelado la entrada con Google. Puedes volver a intentarlo."],
  ["caducado", "La entrada con Google ha caducado. Vuelve a pulsar el botón."],
  ["sin-cuenta", "Esa cuenta de Google no tiene acceso. Entra con tu usuario y contraseña."],
]);

/** The text is chosen here and never comes from the URL, so nobody can write their own message on the page. */
export function googleErrorMessage(code: unknown): string | null {
  if (typeof code !== "string" || !code) return null;
  return MESSAGES.get(code) ?? "No se ha podido entrar con Google. Inténtalo de nuevo.";
}
