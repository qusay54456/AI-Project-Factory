import { LlmError, type LlmClient, type LlmRequest } from "../agents/llm";

export type OpenAIClientOptions = {
  apiKey: string;
  model: string;
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  /** Per-call timeout. Generating a full page can take a while. */
  timeoutMs?: number;
};

const DEFAULT_MAX_OUTPUT_TOKENS = 4000;

/** Minimal Chat Completions client. The key is only ever sent in the header. */
export function createOpenAIClient(options: OpenAIClientOptions): LlmClient {
  const {
    apiKey,
    model,
    fetchImpl = fetch,
    baseUrl = "https://api.openai.com/v1",
    timeoutMs = 150_000,
  } = options;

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
        max_completion_tokens:
          request.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      };
      if (request.json) body.response_format = { type: "json_object" };

      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/chat/completions`, {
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

      if (!response.ok) throw await mapHttpError(response, model);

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

async function mapHttpError(response: Response, model: string): Promise<LlmError> {
  // Only the machine-readable error code is read; the provider's message text
  // is never forwarded because it can contain a fragment of the API key.
  const payload = (await response.json().catch(() => null)) as {
    error?: { code?: unknown };
  } | null;
  const code = typeof payload?.error?.code === "string" ? payload.error.code : "";
  const status = response.status;

  if (status === 401 || status === 403) {
    return new LlmError(
      "auth",
      "The AI provider rejected the server's API key. An authorized person must check OPENAI_API_KEY.",
    );
  }
  if (status === 429) {
    return code === "insufficient_quota"
      ? new LlmError(
          "quota",
          "The AI provider account has no remaining credit or quota. The account owner must check billing.",
        )
      : new LlmError(
          "rate_limit",
          "The AI provider is rate-limiting requests. Wait a minute and try again.",
        );
  }
  if (status === 404 || code === "model_not_found") {
    return new LlmError(
      "model",
      `The model "${model}" is not available for this account. Set OPENAI_MODEL in .env.local to a model you can use.`,
    );
  }
  if (status === 400 || status === 422) {
    return new LlmError(
      "bad_request",
      "The AI provider rejected the request. The configured model may not support these settings (check OPENAI_MODEL).",
    );
  }
  return new LlmError(
    "server",
    "The AI provider had a temporary problem. Please try again.",
  );
}
