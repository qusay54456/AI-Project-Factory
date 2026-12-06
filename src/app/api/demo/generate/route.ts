import { notFound } from "next/navigation";
import { getLlmClient } from "@/lib/ai/server";
import {
  createPipelineStream,
  NDJSON_HEADERS,
  parseIdea,
} from "@/lib/agents/stream";
import { PROJECT_DESCRIPTION_MAX_LENGTH } from "@/lib/auth/validation";
import { isDemoMode } from "@/lib/demo";

// Same real four-agent pipeline as the account app, but with no sign-in, no
// database and nothing saved. It only exists in local demo mode (404 otherwise).
export const maxDuration = 300;

/** One run at a time: every run spends API credit. */
let running = false;

function json(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isDemoMode()) notFound();

  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return json(403, "forbidden", "Cross-site requests are not allowed.");
  }
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return json(415, "bad_request", "Send JSON.");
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
