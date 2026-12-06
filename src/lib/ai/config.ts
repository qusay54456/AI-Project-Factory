/**
 * LLM provider configuration. Read at request time on the server only.
 * Keys come from server-side env vars (never NEXT_PUBLIC_): GEMINI_API_KEY or
 * OPENAI_API_KEY. Both providers speak the OpenAI Chat Completions format.
 */

export type ProviderId = "gemini" | "openai";

export type ProviderSpec = {
  id: ProviderId;
  label: string;
  keyEnv: string;
  modelEnv: string;
  defaultModel: string;
  baseUrl: string;
  /** Name of the "max output tokens" field this provider documents. */
  tokenParam: "max_completion_tokens" | "max_tokens";
  /** Send response_format: json_object for JSON agents. */
  sendJsonMode: boolean;
  /** Sent as reasoning_effort when set. */
  reasoningEffort?: "low";
  /**
   * Extra output tokens added to every request. Gemini counts its internal
   * "thinking" tokens inside the cap, so without headroom a long answer can be
   * cut off.
   */
  outputHeadroom: number;
};

/**
 * Default OpenAI model. Not verified against a live account from the build
 * sandbox: set OPENAI_MODEL if your account uses a different model.
 */
export const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";

/**
 * Default Gemini model: a Flash-Lite model that Google's pricing page lists as
 * free of charge, and whose free daily quota (third-party readings: about 500
 * requests/day) is far larger than the Flash models' (about 20/day). A run uses
 * 4 or 5 requests. Set GEMINI_MODEL to change it; check your limits in AI Studio.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const PROVIDERS: Record<ProviderId, ProviderSpec> = {
  gemini: {
    id: "gemini",
    label: "Gemini",
    keyEnv: "GEMINI_API_KEY",
    modelEnv: "GEMINI_MODEL",
    defaultModel: DEFAULT_GEMINI_MODEL,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    // Google's compatibility docs describe max_tokens as the cap on thinking +
    // visible output, and do not document response_format json_object, so JSON
    // is requested through the prompts and parsed tolerantly instead.
    tokenParam: "max_tokens",
    sendJsonMode: false,
    reasoningEffort: "low",
    outputHeadroom: 4000,
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    keyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    defaultModel: DEFAULT_OPENAI_MODEL,
    baseUrl: "https://api.openai.com/v1",
    tokenParam: "max_completion_tokens",
    sendJsonMode: true,
    outputHeadroom: 0,
  },
};

export type LlmConfig =
  | { ok: true; provider: ProviderSpec; apiKey: string; model: string }
  | { ok: false; message: string };

export const NOT_CONFIGURED_MESSAGE =
  "The AI provider is not configured. An authorized person must add GEMINI_API_KEY (Google Gemini free tier) or OPENAI_API_KEY to the server's .env.local file (see .env.example), then restart the app. No website was generated.";

const fail = (message: string): LlmConfig => ({ ok: false, message });

/**
 * Chooses the provider: LLM_PROVIDER if set, otherwise whichever single key is
 * present. If both keys are present without LLM_PROVIDER we refuse to guess, so
 * a paid OpenAI account is never used by accident.
 */
export function getLlmConfig(
  env: Record<string, string | undefined> = process.env,
): LlmConfig {
  const requested = env.LLM_PROVIDER?.trim().toLowerCase();
  if (requested && requested !== "gemini" && requested !== "openai") {
    return fail('LLM_PROVIDER must be "gemini" or "openai". No website was generated.');
  }

  const hasKey = (id: ProviderId) => Boolean(env[PROVIDERS[id].keyEnv]?.trim());
  let id = requested as ProviderId | undefined;
  if (!id) {
    if (hasKey("gemini") && hasKey("openai")) {
      return fail(
        "Both GEMINI_API_KEY and OPENAI_API_KEY are set. Set LLM_PROVIDER=gemini or LLM_PROVIDER=openai in .env.local to choose one. No website was generated.",
      );
    }
    id = hasKey("gemini") ? "gemini" : hasKey("openai") ? "openai" : undefined;
    if (!id) return fail(NOT_CONFIGURED_MESSAGE);
  }

  const provider = PROVIDERS[id];
  const apiKey = env[provider.keyEnv]?.trim();
  if (!apiKey) {
    return fail(
      `LLM_PROVIDER is "${id}" but ${provider.keyEnv} is not set. Add it to the server's .env.local file and restart the app. No website was generated.`,
    );
  }
  const model = env[provider.modelEnv]?.trim() || provider.defaultModel;
  return { ok: true, provider, apiKey, model };
}
