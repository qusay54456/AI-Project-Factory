import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { createAttemptLimiter } from "@/lib/attempt-limiter";
import {
  createSessionToken,
  DEMO_COOKIE_NAME,
  getHostedDemoConfig,
  verifyAccessCode,
} from "@/lib/demo-access";
import { getDemoKind } from "@/lib/demo";
import { checkJsonPost } from "@/lib/request-guard";

// Best effort only (per server instance): see src/lib/attempt-limiter.ts.
const limiter = createAttemptLimiter({ maxFailures: 5, windowMs: 10 * 60_000 });

function json(status: number, error: string, message: string) {
  return NextResponse.json({ error, message }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Checks the shared access code and, if right, sets the signed session cookie. */
export async function POST(request: Request) {
  if (getDemoKind() !== "hosted") notFound();

  const guard = checkJsonPost(request.headers, { requireOrigin: true });
  if (!guard.ok) return json(guard.status, guard.error, guard.message);

  const config = getHostedDemoConfig();
  if (!config.ok) return json(503, "demo_not_configured", config.message);

  const client = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (limiter.isBlocked(client)) {
    return json(429, "too_many_attempts", "Too many incorrect attempts. Wait a few minutes and try again.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, "bad_request", "The request body is not valid JSON.");
  }
  const code = (body as { code?: unknown } | null)?.code;

  if (!verifyAccessCode(code, config.accessCode)) {
    limiter.recordFailure(client);
    return json(401, "invalid_code", "Incorrect access code.");
  }
  limiter.reset(client);

  const { token, maxAge } = createSessionToken(config.sessionSecret);
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set({
    name: DEMO_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
  return response;
}
