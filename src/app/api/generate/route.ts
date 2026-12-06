import { createClient } from "@/lib/supabase/server";
import { getLlmClient } from "@/lib/ai/server";
import {
  createPipelineStream,
  NDJSON_HEADERS,
  parseIdea,
} from "@/lib/agents/stream";
import {
  PROJECT_DESCRIPTION_MAX_LENGTH,
  validateProjectInput,
} from "@/lib/auth/validation";
import { deriveProjectName } from "@/lib/projects/name";

// Four sequential model calls (plus an optional correction) take a few minutes.
export const maxDuration = 300;

/** One run per user at a time: each run spends API credit. (Per server instance.) */
const activeUsers = new Set<string>();

function json(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  // Same-origin only: a cross-site page must not be able to spend credit.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return json(403, "forbidden", "Cross-site requests are not allowed.");
  }
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return json(415, "bad_request", "Send JSON.");
  }

  // Verified with the auth server, same as every other private action.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return json(401, "unauthorized", "Please sign in again.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, "bad_request", "The request body is not valid JSON.");
  }
  const input = (body ?? {}) as { name?: unknown };
  const parsedIdea = parseIdea(body, PROJECT_DESCRIPTION_MAX_LENGTH);
  if (!parsedIdea.ok) return json(400, "bad_request", parsedIdea.message);
  const idea = parsedIdea.idea;
  const providedName = typeof input.name === "string" ? input.name.trim() : "";
  const parsed = validateProjectInput(providedName || deriveProjectName(idea), idea);
  if (!parsed.ok) return json(400, "bad_request", parsed.error);

  // Checked before anything is saved or any credit is spent.
  const llm = getLlmClient();
  if (!llm.ok) return json(503, "not_configured", llm.message);

  if (activeUsers.has(user.id)) {
    return json(429, "busy", "A generation is already running for your account.");
  }

  // Existing `projects` table: name + original idea. owner_id is filled in by
  // the database from the verified login; no schema change.
  const { data: project, error: saveError } = await supabase
    .from("projects")
    .insert({ name: parsed.value.name, description: parsed.value.description })
    .select("id, name")
    .single();
  if (saveError || !project) {
    return json(500, "save_failed", "Could not save the project. Please try again.");
  }

  activeUsers.add(user.id);
  const stream = createPipelineStream({
    llm: llm.client,
    idea,
    signal: request.signal,
    initialEvents: [{ type: "project", id: project.id, name: project.name }],
    onFinish: () => activeUsers.delete(user.id),
  });

  return new Response(stream, { headers: NDJSON_HEADERS });
}
