import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getLlmClient } from "@/lib/ai/server";
import {
  createPipelineStream,
  NDJSON_HEADERS,
  parseIdea,
} from "@/lib/agents/stream";
import { PROJECT_DESCRIPTION_MAX_LENGTH } from "@/lib/auth/validation";
import { getDemoKind } from "@/lib/demo";
import {
  DEMO_COOKIE_NAME,
  getHostedDemoConfig,
  verifySessionToken,
} from "@/lib/demo-access";
import { checkJsonPost } from "@/lib/request-guard";

// Same real four-agent pipeline as the account app, with no database and
// nothing saved. It exists only in local demo mode or hosted demo mode (404
// otherwise). In hosted mode every request needs a valid signed session cookie.
export const maxDuration = 300;

/**
 * One run at a time per server instance, because every run spends AI quota.
 * On Vercel there can be several instances, so this is best effort and is not a
 * global limit; the AI provider's free-tier quota is the hard ceiling.
 */
let running = false;

function json(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const kind = getDemoKind();
  if (!kind) notFound();

  const guard = checkJsonPost(request.headers, { requireOrigin: kind === "hosted" });
  if (!guard.ok) return json(guard.status, guard.error, guard.message);

  if (kind === "hosted") {
    const config = getHostedDemoConfig();
    if (!config.ok) return json(503, "demo_not_configured", config.message);
    const token = (await cookies()).get(DEMO_COOKIE_NAME)?.value;
    if (!verifySessionToken(token, config.sessionSecret)) {
      return json(
        401,
        "unauthorized",
        "Your demo session is missing or has expired. Reload the page and enter the access code again.",
      );
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, "bad_request", "The request body is not valid JSON.");
  }
  const parsed = parseIdea(body, PROJECT_DESCRIPTION_MAX_LENGTH);
  if (!parsed.ok) return json(400, "bad_request", parsed.message);

  const llm = getLlmClient();
  if (!llm.ok) return json(503, "not_configured", llm.message);

  if (running) {
    return json(429, "busy", "A generation is already running. Wait for it to finish.");
  }
  running = true;

  const stream = createPipelineStream({
    llm: llm.client,
    idea: parsed.idea,
    signal: request.signal,
    onFinish: () => {
      running = false;
    },
  });
  return new Response(stream, { headers: NDJSON_HEADERS });
}
