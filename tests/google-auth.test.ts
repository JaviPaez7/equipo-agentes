import { createHash } from "node:crypto";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ATTEMPT_COOKIE,
  googleAuthUrl,
  googleConfig,
  googleErrorMessage,
  newAttempt,
  readAttempt,
  verifiedEmail,
} from "@/lib/auth/google";
import { safeNext } from "@/lib/auth/next";

const mocks = vi.hoisted(() => ({ rows: [] as unknown[], createSession: vi.fn(), jwks: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ createSession: mocks.createSession }));
vi.mock("@/lib/db", () => ({
  getDb: () => ({ select: () => ({ from: () => ({ where: async () => mocks.rows }) }) }),
}));
vi.mock("jose", async (original) => ({
  ...(await original<typeof import("jose")>()),
  createRemoteJWKSet: () => (header: never, token: never) => mocks.jwks(header, token),
}));

const ENV = { GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret", GOOGLE_USERS: "Ana@Gmail.com=ana, luis@x.es=luis" };
const REDIRECT = "https://trio.test/api/auth/google/callback";
const config = googleConfig(ENV)!;

let keys: JWTVerifyGetKey;
let privateKey: CryptoKey;
beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: "RS256" }] });
  mocks.jwks.mockImplementation((header, token) => keys(header, token));
});
beforeEach(() => {
  for (const [name, value] of Object.entries(ENV)) vi.stubEnv(name, value);
  mocks.rows = [{ id: "1", username: "ana" }];
  mocks.createSession.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function idToken(claims: Record<string, unknown>, { audience = "client", issuer = "https://accounts.google.com" } = {}) {
  return new SignJWT(claims).setProtectedHeader({ alg: "RS256" }).setIssuer(issuer).setAudience(audience).setExpirationTime("5m").sign(privateKey);
}
function googleAnswers(token: string, ok = true) {
  const fetchMock = vi.fn<(url: string, init: { body: URLSearchParams }) => Promise<unknown>>(async () => ({
    ok,
    status: ok ? 200 : 400,
    json: async () => ({ id_token: token }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("safeNext", () => {
  it("keeps same-site paths and rejects the rest", () => {
    expect(safeNext("/runs/1?x=2")).toBe("/runs/1?x=2");
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "runs", "", null, ["/a"]]) expect(safeNext(bad)).toBe("/");
  });
});

describe("configuration", () => {
  it("needs the three variables", () => {
    expect(config.users.get("ana@gmail.com")).toBe("ana");
    for (const name of Object.keys(ENV)) expect(googleConfig({ ...ENV, [name]: " " })).toBeNull();
    expect(googleConfig({ ...ENV, GOOGLE_USERS: "ana@gmail.com" })).toBeNull();
  });
  it("sends state, nonce and the PKCE challenge, never the verifier", () => {
    const attempt = newAttempt("/");
    const url = new URL(googleAuthUrl(config, attempt, REDIRECT));
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("state")).toBe(attempt.state);
    expect(url.searchParams.get("nonce")).toBe(attempt.nonce);
    expect(url.searchParams.get("code_challenge")).toBe(createHash("sha256").update(attempt.verifier).digest("base64url"));
    expect(url.toString()).not.toContain(attempt.verifier);
  });
  it("ignores broken cookies and unknown error codes", () => {
    for (const bad of [undefined, "", "x", "{}", '{"state":"a"}', "null"]) expect(readAttempt(bad)).toBeNull();
    expect(googleErrorMessage("<b>hola</b>")).toBe("No se ha podido entrar con Google. Inténtalo de nuevo.");
    expect(googleErrorMessage(undefined)).toBeNull();
  });
});

describe("verifiedEmail", () => {
  const attempt = newAttempt("/");
  const check = () => verifiedEmail(config, attempt, "code", REDIRECT, keys);

  it("returns the address Google vouches for and proves the verifier", async () => {
    const fetchMock = googleAnswers(await idToken({ email: "Ana@gmail.com", email_verified: true, nonce: attempt.nonce }));
    expect(await check()).toBe("ana@gmail.com");
    expect(fetchMock.mock.calls[0][1].body.get("code_verifier")).toBe(attempt.verifier);
  });
  it("rejects an unverified address", async () => {
    googleAnswers(await idToken({ email: "ana@gmail.com", email_verified: false, nonce: attempt.nonce }));
    expect(await check()).toBeNull();
  });
  it("rejects another nonce, audience, issuer or signature, and a refused code", async () => {
    const claims = { email: "ana@gmail.com", email_verified: true, nonce: attempt.nonce };
    googleAnswers(await idToken({ ...claims, nonce: "other" }));
    await expect(check()).rejects.toThrow();
    googleAnswers(await idToken(claims, { audience: "other" }));
    await expect(check()).rejects.toThrow();
    googleAnswers(await idToken(claims, { issuer: "https://evil.com" }));
    await expect(check()).rejects.toThrow();
    const other = await generateKeyPair("RS256");
    googleAnswers(await new SignJWT(claims).setProtectedHeader({ alg: "RS256" }).setIssuer("https://accounts.google.com").setAudience("client").setExpirationTime("5m").sign(other.privateKey));
    await expect(check()).rejects.toThrow();
    googleAnswers("", false);
    await expect(check()).rejects.toThrow();
  });
});

describe("routes", () => {
  async function comeBack(query: string, attempt = newAttempt("/runs/7"), cookie = JSON.stringify(attempt)) {
    const { GET } = await import("@/app/api/auth/google/callback/route");
    const request = new NextRequest(`${REDIRECT}?${query.replace("STATE", attempt.state)}`);
    if (cookie) request.cookies.set(ATTEMPT_COOKIE, cookie);
    const response = await GET(request);
    return { to: response.headers.get("location")?.replace("https://trio.test", ""), cleared: response.cookies.get(ATTEMPT_COOKIE)?.value === "" };
  }
  async function withGoogle(email: string, verified = true) {
    const attempt = newAttempt("/runs/7");
    googleAnswers(await idToken({ email, email_verified: verified, nonce: attempt.nonce }));
    return comeBack("code=c&state=STATE", attempt);
  }

  it("starts at Google with a cookie, and does nothing without credentials", async () => {
    const { GET } = await import("@/app/api/auth/google/route");
    const response = await GET(new NextRequest("https://trio.test/api/auth/google?next=//evil.com"));
    expect(new URL(response.headers.get("location")!).searchParams.get("redirect_uri")).toBe(REDIRECT);
    expect(readAttempt(response.cookies.get(ATTEMPT_COOKIE)?.value)?.next).toBe("/");
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    expect((await GET(new NextRequest("https://trio.test/api/auth/google"))).headers.get("location")).toContain("/login?google=fallo");
  });
  it("opens the existing account and returns where it was", async () => {
    expect(await withGoogle("ana@gmail.com")).toEqual({ to: "/runs/7", cleared: true });
    expect(mocks.createSession).toHaveBeenCalledWith({ userId: "1", username: "ana" });
  });
  it("never opens a session for anyone else", async () => {
    expect((await withGoogle("otra@gmail.com")).to).toBe("/login?google=sin-cuenta");
    expect((await withGoogle("ana@gmail.com", false)).to).toBe("/login?google=sin-cuenta");
    mocks.rows = [];
    expect((await withGoogle("ana@gmail.com")).to).toBe("/login?google=sin-cuenta");
    expect((await comeBack("code=c&state=other")).to).toBe("/login?google=caducado");
    expect((await comeBack("code=c&state=STATE", undefined, "")).to).toBe("/login?google=caducado");
    expect((await comeBack("error=access_denied&state=STATE")).to).toBe("/login?google=cancelado");
    expect((await comeBack("state=STATE")).to).toBe("/login?google=fallo");
    googleAnswers("", false);
    expect((await comeBack("code=c&state=STATE")).to).toBe("/login?google=fallo");
    expect(mocks.createSession).not.toHaveBeenCalled();
  });
});
