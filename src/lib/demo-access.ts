import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Access-code gate for the hosted demo.
 *
 *  - DEMO_ACCESS_CODE: the shared code people type in. Never leaves the server.
 *  - DEMO_SESSION_SECRET: signs the session cookie. Separate from the code and
 *    from the AI key, so leaking one does not reveal the others.
 *
 * A session is a signed, expiring token in an HttpOnly cookie. It proves "this
 * browser entered the code recently" and nothing else.
 */

export const DEMO_COOKIE_NAME = "__Host-demo_session";
export const SESSION_TTL_SECONDS = 2 * 60 * 60;
export const MIN_ACCESS_CODE_LENGTH = 12;
export const MIN_SESSION_SECRET_LENGTH = 32;
export const MAX_ACCESS_CODE_INPUT_LENGTH = 200;

export type HostedDemoConfig =
  | { ok: true; accessCode: string; sessionSecret: string }
  | { ok: false; message: string };

/** Constant-time string comparison (hashes first, so length is not leaked). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Fails closed: if anything is missing or weak, the hosted demo refuses to
 * generate. Messages name settings, never values.
 */
export function getHostedDemoConfig(
  env: Record<string, string | undefined> = process.env,
): HostedDemoConfig {
  const accessCode = env.DEMO_ACCESS_CODE?.trim() ?? "";
  const sessionSecret = env.DEMO_SESSION_SECRET?.trim() ?? "";
  const fail = (message: string): HostedDemoConfig => ({
    ok: false,
    message: `The hosted demo is not configured: ${message} Nothing can be generated.`,
  });

  if (!accessCode || !sessionSecret) {
    return fail("the site owner must set DEMO_ACCESS_CODE and DEMO_SESSION_SECRET.");
  }
  if (accessCode.length < MIN_ACCESS_CODE_LENGTH) {
    return fail(`DEMO_ACCESS_CODE must be at least ${MIN_ACCESS_CODE_LENGTH} characters.`);
  }
  if (sessionSecret.length < MIN_SESSION_SECRET_LENGTH) {
    return fail(`DEMO_SESSION_SECRET must be at least ${MIN_SESSION_SECRET_LENGTH} characters.`);
  }
  if (safeEqual(accessCode, sessionSecret)) {
    return fail("DEMO_ACCESS_CODE and DEMO_SESSION_SECRET must be different.");
  }
  for (const name of ["GEMINI_API_KEY", "OPENAI_API_KEY"]) {
    const key = env[name]?.trim();
    if (key && (safeEqual(accessCode, key) || safeEqual(sessionSecret, key))) {
      return fail(`the access code and session secret must be different from ${name}.`);
    }
  }
  return { ok: true, accessCode, sessionSecret };
}

export function verifyAccessCode(input: unknown, accessCode: string): boolean {
  if (typeof input !== "string") return false;
  const candidate = input.trim();
  if (candidate.length === 0 || candidate.length > MAX_ACCESS_CODE_INPUT_LENGTH) {
    return false;
  }
  return safeEqual(candidate, accessCode);
}

const sign = (secret: string, payload: string) =>
  createHmac("sha256", secret).update(payload).digest("base64url");

export function createSessionToken(
  secret: string,
  nowMs: number = Date.now(),
  ttlSeconds: number = SESSION_TTL_SECONDS,
): { token: string; maxAge: number } {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `v1.${exp}.${randomBytes(16).toString("hex")}`;
  return { token: `${payload}.${sign(secret, payload)}`, maxAge: ttlSeconds };
}

export function verifySessionToken(
  token: string | null | undefined,
  secret: string,
  nowMs: number = Date.now(),
): boolean {
  if (typeof token !== "string" || token.length === 0 || token.length > 200) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isInteger(exp)) return false;
  const expMs = exp * 1000;
  if (expMs <= nowMs) return false; // expired
  if (expMs > nowMs + (SESSION_TTL_SECONDS + 60) * 1000) return false; // implausibly far ahead
  if (!/^[0-9a-f]{32}$/.test(parts[2])) return false;
  return safeEqual(sign(secret, `v1.${parts[1]}.${parts[2]}`), parts[3]);
}
