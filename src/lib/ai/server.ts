import "server-only";
import type { LlmClient } from "@/lib/agents/llm";
import { createChatCompletionsClient } from "./chat-client";
import { getLlmConfig, type LlmConfig } from "./config";

/** Server-only entry point: builds the one shared LLM client, or explains why not. */
export function getLlmClient():
  | { ok: true; client: LlmClient; provider: string; model: string }
  | Extract<LlmConfig, { ok: false }> {
  const config = getLlmConfig();
  if (!config.ok) return config;
  return {
    ok: true,
    provider: config.provider.id,
    model: config.model,
    client: createChatCompletionsClient({
      provider: config.provider,
      apiKey: config.apiKey,
      model: config.model,
    }),
  };
}
