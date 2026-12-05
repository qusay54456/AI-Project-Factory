/** The only thing the agents know about the model provider. */

export type LlmRequest = {
  system: string;
  user: string;
  /** Ask the provider for a single JSON object. */
  json?: boolean;
  maxOutputTokens?: number;
  signal?: AbortSignal;
};

export interface LlmClient {
  /** Returns the model's text reply. Throws LlmError on failure. */
  complete(request: LlmRequest): Promise<string>;
}

export type LlmErrorCode =
  | "not_configured"
  | "auth"
  | "quota"
  | "rate_limit"
  | "model"
  | "bad_request"
  | "timeout"
  | "truncated"
  | "network"
  | "server"
  | "bad_response"
  | "aborted";

/**
 * `message` is always safe to show to the user: it is written by us and never
 * contains the provider's raw error text (which can echo part of an API key).
 */
export class LlmError extends Error {
  readonly code: LlmErrorCode;
  constructor(code: LlmErrorCode, message: string) {
    super(message);
    this.name = "LlmError";
    this.code = code;
  }
}
