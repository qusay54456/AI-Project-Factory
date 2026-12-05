/**
 * OpenAI configuration. Read at request time on the server only.
 * The key comes from OPENAI_API_KEY (server-side env, never NEXT_PUBLIC_).
 */

/**
 * Default model. Not verified against a live account from the build sandbox:
 * set OPENAI_MODEL in .env.local if your account uses a different model.
 */
export const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";

export type OpenAIConfig =
  | { ok: true; apiKey: string; model: string }
  | { ok: false; message: string };

export const NOT_CONFIGURED_MESSAGE =
  "The AI provider is not configured. An authorized person must add OPENAI_API_KEY to the server's .env.local file (see .env.example), then restart the app. No website was generated.";

export function getOpenAIConfig(
  env: Record<string, string | undefined> = process.env,
): OpenAIConfig {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) return { ok: false, message: NOT_CONFIGURED_MESSAGE };
  const model = env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
  return { ok: true, apiKey, model };
}
