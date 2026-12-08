import { describe, expect, it } from "vitest";
import { createAttemptLimiter } from "../../src/lib/attempt-limiter";
import { getDemoKind, getDemoRedirect, isDemoMode, isHostedDemoMode } from "../../src/lib/demo";
import {
  createSessionToken,
  DEMO_COOKIE_NAME,
  getHostedDemoConfig,
  safeEqual,
  SESSION_TTL_SECONDS,
  verifyAccessCode,
  verifySessionToken,
} from "../../src/lib/demo-access";
import { checkJsonPost } from "../../src/lib/request-guard";

const CODE = "correct-horse-battery";
const SECRET = "s".repeat(40);
const goodEnv = { DEMO_ACCESS_CODE: CODE, DEMO_SESSION_SECRET: SECRET };

describe("demo kinds: local demo is unchanged, hosted demo is explicit", () => {
  it("local demo: same rules as before (flag + development + not Vercel)", () => {
    expect(getDemoKind({ DEMO_MODE: "true", NODE_ENV: "development" })).toBe("local");
    expect(isDemoMode({ DEMO_MODE: "true", NODE_ENV: "production" })).toBe(false);
    expect(isDemoMode({ DEMO_MODE: "true", NODE_ENV: "development", VERCEL: "1" })).toBe(false);
  });

  it("hosted demo needs HOSTED_DEMO_MODE=true AND Vercel Production", () => {
    expect(getDemoKind({ HOSTED_DEMO_MODE: "true", VERCEL_ENV: "production" })).toBe("hosted");
    expect(isHostedDemoMode({ HOSTED_DEMO_MODE: "true", VERCEL_ENV: "production", VERCEL: "1" })).toBe(true);
  });

  it.each([
    ["flag missing", { VERCEL_ENV: "production" }],
    ["flag not exactly true", { HOSTED_DEMO_MODE: "1", VERCEL_ENV: "production" }],
    ["Vercel preview", { HOSTED_DEMO_MODE: "true", VERCEL_ENV: "preview" }],
    ["Vercel development", { HOSTED_DEMO_MODE: "true", VERCEL_ENV: "development" }],
    ["not on Vercel (e.g. local production build)", { HOSTED_DEMO_MODE: "true", NODE_ENV: "production" }],
    ["empty env", {}],
  ])("hosted demo is off: %s", (_n, env) => {
    expect(getDemoKind(env)).toBeNull();
  });

  it("the account pages are redirected to /demo in either demo kind", () => {
    expect(getDemoRedirect("/dashboard")).toBe("/demo");
    expect(getDemoRedirect("/demo")).toBeNull();
  });
});

describe("getHostedDemoConfig fails closed", () => {
  it("accepts a strong, separate code and secret", () => {
    expect(getHostedDemoConfig(goodEnv)).toEqual({ ok: true, accessCode: CODE, sessionSecret: SECRET });
  });

  it.each([
    ["nothing set", {}, /DEMO_ACCESS_CODE and DEMO_SESSION_SECRET/],
    ["no secret", { DEMO_ACCESS_CODE: CODE }, /DEMO_ACCESS_CODE and DEMO_SESSION_SECRET/],
    ["short code", { ...goodEnv, DEMO_ACCESS_CODE: "short" }, /at least 12/],
    ["short secret", { ...goodEnv, DEMO_SESSION_SECRET: "short" }, /at least 32/],
    ["code equals secret", { DEMO_ACCESS_CODE: "x".repeat(40), DEMO_SESSION_SECRET: "x".repeat(40) }, /different/],
    ["code equals Gemini key", { ...goodEnv, GEMINI_API_KEY: CODE }, /GEMINI_API_KEY/],
    ["secret equals OpenAI key", { ...goodEnv, OPENAI_API_KEY: SECRET }, /OPENAI_API_KEY/],
  ])("refuses: %s", (_n, env, text) => {
    const result = getHostedDemoConfig(env);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(text);
    // messages name settings but never reveal values
    expect(JSON.stringify(result)).not.toContain(CODE);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it("ignores stray whitespace pasted into the Vercel form", () => {
    expect(getHostedDemoConfig({ DEMO_ACCESS_CODE: `${CODE}\n`, DEMO_SESSION_SECRET: ` ${SECRET}` })).toMatchObject({
      ok: true,
      accessCode: CODE,
    });
  });
});

describe("access code verification", () => {
  it("accepts only the exact code (surrounding spaces tolerated)", () => {
    expect(verifyAccessCode(CODE, CODE)).toBe(true);
    expect(verifyAccessCode(`  ${CODE} `, CODE)).toBe(true);
    expect(verifyAccessCode("correct-horse-batterz", CODE)).toBe(false);
    expect(verifyAccessCode(CODE.toUpperCase(), CODE)).toBe(false);
    expect(verifyAccessCode(CODE + "x", CODE)).toBe(false);
  });

  it("rejects non-strings, empty and oversized input", () => {
    for (const bad of [undefined, null, 123, {}, [], "", "   ", "x".repeat(201)]) {
      expect(verifyAccessCode(bad, CODE)).toBe(false);
    }
  });

  it("safeEqual compares different lengths without throwing", () => {
    expect(safeEqual("a", "a")).toBe(true);
    expect(safeEqual("a", "abcdef")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});

describe("session tokens", () => {
  const now = 1_800_000_000_000;

  it("verifies a fresh token and carries no secret or code", () => {
    const { token, maxAge } = createSessionToken(SECRET, now);
    expect(maxAge).toBe(SESSION_TTL_SECONDS);
    expect(verifySessionToken(token, SECRET, now + 1000)).toBe(true);
    expect(token).not.toContain(SECRET);
    expect(token).not.toContain(CODE);
  });

  it("is short-lived: valid just before expiry, invalid at and after it", () => {
    const { token } = createSessionToken(SECRET, now);
    const expiry = now + SESSION_TTL_SECONDS * 1000;
    expect(verifySessionToken(token, SECRET, expiry - 1000)).toBe(true);
    expect(verifySessionToken(token, SECRET, expiry)).toBe(false);
    expect(verifySessionToken(token, SECRET, expiry + 3_600_000)).toBe(false);
  });

  it("rejects a token signed with a different secret", () => {
    const { token } = createSessionToken("o".repeat(40), now);
    expect(verifySessionToken(token, SECRET, now)).toBe(false);
  });

  it("rejects tampering with expiry, nonce or signature", () => {
    const { token } = createSessionToken(SECRET, now);
    const [v, exp, nonce, sig] = token.split(".");
    const longer = String(Number(exp) + 99999);
    expect(verifySessionToken([v, longer, nonce, sig].join("."), SECRET, now)).toBe(false);
    expect(verifySessionToken([v, exp, "0".repeat(32), sig].join("."), SECRET, now)).toBe(false);
    expect(verifySessionToken([v, exp, nonce, sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A")].join("."), SECRET, now)).toBe(false);
  });

  it("rejects a token claiming an implausibly distant expiry even if correctly signed", () => {
    const { token } = createSessionToken(SECRET, now, 10 * 365 * 24 * 3600);
    expect(verifySessionToken(token, SECRET, now)).toBe(false);
  });

  it.each([undefined, null, "", "garbage", "v1.1.2", "v2.1.abc.def", "a.b.c.d", "x".repeat(500)])(
    "rejects malformed input %j",
    (bad) => {
      expect(verifySessionToken(bad as string | null | undefined, SECRET, now)).toBe(false);
    },
  );

  it("each login gets a different token", () => {
    expect(createSessionToken(SECRET, now).token).not.toBe(createSessionToken(SECRET, now).token);
  });

  it("uses a __Host- cookie name (Secure, Path=/, no Domain)", () => {
    expect(DEMO_COOKIE_NAME.startsWith("__Host-")).toBe(true);
  });
});

describe("checkJsonPost: origin and content type", () => {
  const h = (init: Record<string, string>) => new Headers(init);
  const json = { "content-type": "application/json", host: "demo.example.com" };

  it("accepts same-origin JSON", () => {
    expect(checkJsonPost(h({ ...json, origin: "https://demo.example.com" }))).toEqual({ ok: true });
  });

  it("rejects a cross-site or malformed Origin", () => {
    for (const origin of ["https://evil.example", "not a url", "https://demo.example.com.evil.io"]) {
      const r = checkJsonPost(h({ ...json, origin }));
      expect(r).toMatchObject({ ok: false, status: 403 });
    }
  });

  it("requireOrigin refuses a missing Origin; lenient mode allows it (local demo)", () => {
    expect(checkJsonPost(h(json), { requireOrigin: true })).toMatchObject({ ok: false, status: 403 });
    expect(checkJsonPost(h(json))).toEqual({ ok: true });
  });

  it("rejects non-JSON content types", () => {
    const base = { host: "demo.example.com", origin: "https://demo.example.com" };
    expect(checkJsonPost(h({ ...base, "content-type": "text/plain" }))).toMatchObject({ ok: false, status: 415 });
    expect(checkJsonPost(h({ ...base, "content-type": "application/x-www-form-urlencoded" }))).toMatchObject({ ok: false, status: 415 });
    expect(checkJsonPost(h(base))).toMatchObject({ ok: false, status: 415 });
  });
});

describe("attempt limiter (best effort, per instance)", () => {
  it("blocks after the maximum failures and recovers after the window", () => {
    const l = createAttemptLimiter({ maxFailures: 3, windowMs: 1000 });
    for (let i = 0; i < 2; i++) l.recordFailure("ip", 0);
    expect(l.isBlocked("ip", 0)).toBe(false);
    l.recordFailure("ip", 0);
    expect(l.isBlocked("ip", 500)).toBe(true);
    expect(l.isBlocked("other", 500)).toBe(false);
    expect(l.isBlocked("ip", 1001)).toBe(false);
  });

  it("reset clears a client, and memory use is bounded", () => {
    const l = createAttemptLimiter({ maxFailures: 1, windowMs: 10_000, maxKeys: 5 });
    l.recordFailure("a", 0);
    l.reset("a");
    expect(l.isBlocked("a", 1)).toBe(false);
    for (let i = 0; i < 50; i++) l.recordFailure(`k${i}`, 0);
    expect(l.isBlocked("k49", 1)).toBe(true);
  });
});
