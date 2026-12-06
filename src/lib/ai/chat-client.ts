import { LlmError, type LlmClient, type LlmRequest } from "../agents/llm";
import type { ProviderSpec } from "./config";

export type ChatClientOptions = {
  provider: ProviderSpec;
  apiKey: string;
  model: string;
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
  /** Overrides provider.baseUrl (tests). */
  baseUrl?: string;
  /** Per-call timeout. Generating a full page can take a while. */
  timeoutMs?: number;
};

const DEFAULT_MAX_OUTPUT_TOKENS = 4000;

/**
 * Minimal OpenAI-format Chat Completions client, used for both OpenAI and
 * Google's OpenAI-compatible Gemini endpoint. The key is only ever sent in the
 * Authorization header.
 */
export function createChatCompletionsClient(options: ChatClientOptions): LlmClient {
  const { provider, apiKey, model, fetchImpl = fetch, timeoutMs = 150_000 } = options;
  const endpoint = `${(options.baseUrl ?? provider.baseUrl).replace(/\/+$/, "")}/chat/completions`;

  return {
    async complete(request: LlmRequest): Promise<string> {
      const signals = [AbortSignal.timeout(timeoutMs)];
      if (request.signal) signals.push(request.signal);

      const body: Record<string, unknown> = {
        model,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
        [provider.tokenParam]:
          (request.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS) +
          provider.outputHeadroom,
      };
      if (request.json && provider.sendJsonMode) {
        body.response_format = { type: "json_object" };
      }
      if (provider.reasoningEffort) body.reasoning_effort = provider.reasoningEffort;

      let response: Response;
      try {
        response = await fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.any(signals),
        });
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (request.signal?.aborted) {
          throw new LlmError("aborted", "The request was cancelled.");
        }
        if (name === "TimeoutError") {
          throw new LlmError(
            "timeout",
            "The AI provider took too long to answer. Please try again.",
          );
        }
        throw new LlmError(
          "network",
          "Could not reach the AI provider. Check the server's internet connection.",
        );
      }

      if (!response.ok) throw await mapHttpError(response, provider, model);

      let data: unknown;
      try {
        data = await response.json();
      } catch {
        throw new LlmError("bad_response", "The AI provider sent an unreadable reply.");
      }

      const choice = (data as { choices?: unknown[] } | null)?.choices?.[0] as
        | {
            finish_reason?: string;
            message?: { content?: unknown; refusal?: unknown };
          }
        | undefined;
      const content = choice?.message?.content;

      if (choice?.finish_reason === "length") {
        throw new LlmError(
          "truncated",
          "The AI's answer was cut off because it was too long. Try a simpler idea.",
        );
      }
      if (typeof content !== "string" || content.trim() === "") {
        throw new LlmError(
          "bad_response",
          choice?.message?.refusal
            ? "The AI declined to answer this request."
            : "The AI provider returned an empty answer.",
        );
      }
      return content;
    },
  };
}

type ErrorInfo = { code: string; status: string; message: string };

/** Error bodies are an object (OpenAI) or a one-item array (Gemini). */
function readErrorInfo(payload: unknown): ErrorInfo {
  const first = Array.isArray(payload) ? payload[0] : payload;
  const err = (first as { error?: Record<string, unknown> } | null)?.error ?? {};
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return { code: text(err.code), status: text(err.status), message: text(err.message) };
}

async function mapHttpError(
  response: Response,
  provider: ProviderSpec,
  model: string,
): Promise<LlmError> {
  // The provider's message text is only inspected, never forwarded: it can
  // contain a fragment of the API key.
  const info = readErrorInfo(await response.json().catch(() => null));
  const status = response.status;
  const gemini = provider.id === "gemini";

  const badKey =
    status === 401 ||
    status === 403 ||
    (status === 400 && /api[ _]?key/i.test(`${info.message} ${info.status}`));
  if (badKey) {
    return new LlmError(
      "auth",
      gemini
        ? `Google rejected the server's API key (or the Google project is not eligible for the free tier). An authorized person must check ${provider.keyEnv} and the project in Google AI Studio.`
        : `The AI provider rejected the server's API key. An authorized person must check ${provider.keyEnv}.`,
    );
  }
  if (status === 429) {
    if (gemini) {
      return new LlmError(
        "rate_limit",
        `The Gemini free-tier limit was reached. Wait a minute and try again; if it keeps failing, the daily quota is used up (it resets at midnight Pacific time). A Flash-Lite model such as ${provider.defaultModel} has a much larger free daily quota: set ${provider.modelEnv}.`,
      );
    }
    return info.code === "insufficient_quota"
      ? new LlmError(
          "quota",
          "The AI provider account has no remaining credit or quota. The account owner must check billing.",
        )
      : new LlmError(
          "rate_limit",
          "The AI provider is rate-limiting requests. Wait a minute and try again.",
        );
  }
  if (status === 404 || info.code === "model_not_found") {
    return new LlmError(
      "model",
      `The model "${model}" is not available for this account. Set ${provider.modelEnv} in .env.local to a model you can use.`,
    );
  }
  if (status === 400 || status === 422) {
    return new LlmError(
      "bad_request",
      `The AI provider rejected the request. The configured model may not support these settings (check ${provider.modelEnv}).`,
    );
  }
  return new LlmError(
    "server",
    "The AI provider had a temporary problem. Please try again.",
  );
}
