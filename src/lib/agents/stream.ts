import { LlmError, type LlmClient } from "./llm";
import { PipelineError, runPipeline } from "./pipeline";
import type { PipelineEvent } from "./types";

export const NDJSON_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Accel-Buffering": "no",
} as const;

export const MIN_IDEA_LENGTH = 10;

/** Shared by the account route and the demo route. */
export function parseIdea(
  body: unknown,
  maxLength: number,
): { ok: true; idea: string } | { ok: false; message: string } {
  const raw = (body ?? {}) as { idea?: unknown };
  const idea = typeof raw.idea === "string" ? raw.idea.trim() : "";
  if (idea.length < MIN_IDEA_LENGTH) {
    return { ok: false, message: "Describe your website idea in a sentence or two." };
  }
  if (idea.length > maxLength) {
    return { ok: false, message: `The idea must be at most ${maxLength} characters.` };
  }
  return { ok: true, idea };
}

/**
 * Runs the four-agent pipeline and streams its real events as newline-delimited
 * JSON. `onFinish` always runs (success, failure or cancel).
 */
export function createPipelineStream(options: {
  llm: LlmClient;
  idea: string;
  signal?: AbortSignal;
  initialEvents?: PipelineEvent[];
  onFinish?: () => void;
}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (event: PipelineEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };
      options.initialEvents?.forEach(emit);
      try {
        await runPipeline(options.llm, options.idea, emit, options.signal);
      } catch (error) {
        if (error instanceof PipelineError) {
          emit({ type: "error", agent: error.agent, message: error.message });
        } else if (!(error instanceof LlmError && error.code === "aborted")) {
          // Log the error class only, never request data or keys.
          console.error("generate: unexpected failure", error instanceof Error ? error.name : "unknown");
          emit({ type: "error", message: "Unexpected error. Please try again." });
        }
      } finally {
        options.onFinish?.();
        if (open) controller.close();
      }
    },
  });
}
