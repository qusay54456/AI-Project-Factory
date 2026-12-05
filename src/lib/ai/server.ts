import "server-only";
import type { LlmClient } from "@/lib/agents/llm";
import { getOpenAIConfig, type OpenAIConfig } from "./config";
import { createOpenAIClient } from "./openai";

/** Server-only entry point: builds the one shared LLM client, or explains why not. */
export function getLlmClient():
  | { ok: true; client: LlmClient; model: string }
  | Extract<OpenAIConfig, { ok: false }> {
  const config = getOpenAIConfig();
  if (!config.ok) return config;
  return {
    ok: true,
    model: config.model,
    client: createOpenAIClient({ apiKey: config.apiKey, model: config.model }),
  };
}
