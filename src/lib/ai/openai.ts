import type { LlmClient } from "../agents/llm";
import { createChatCompletionsClient, type ChatClientOptions } from "./chat-client";
import { PROVIDERS } from "./config";

/** OpenAI client (kept for compatibility; see chat-client.ts for the shared code). */
export function createOpenAIClient(
  options: Omit<ChatClientOptions, "provider">,
): LlmClient {
  return createChatCompletionsClient({ ...options, provider: PROVIDERS.openai });
}
