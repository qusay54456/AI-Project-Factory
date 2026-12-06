import { describe, expect, it } from "vitest";
import { LlmError } from "../../src/lib/agents/llm";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENAI_MODEL,
  getLlmConfig,
  NOT_CONFIGURED_MESSAGE,
  PROVIDERS,
} from "../../src/lib/ai/config";
import { createOpenAIClient } from "../../src/lib/ai/openai";

const KEY = "sk-test-SECRET-0123456789";

function fakeFetch(status: number, body: unknown, capture?: { init?: RequestInit; url?: string }) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (capture) {
      capture.url = String(url);
      capture.init = init;
    }
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

const ok = (content: string, finish = "stop") => ({
  choices: [{ finish_reason: finish, message: { content } }],
});

const client = (fetchImpl: typeof fetch, model = "test-model") =>
  createOpenAIClient({ apiKey: KEY, model, fetchImpl });

const req = { system: "sys", user: "usr" };

describe("getLlmConfig: provider selection", () => {
  it("reports a clear message naming both keys when nothing is set", () => {
    expect(getLlmConfig({})).toEqual({ ok: false, message: NOT_CONFIGURED_MESSAGE });
    expect(getLlmConfig({ OPENAI_API_KEY: "   ", GEMINI_API_KEY: "" }).ok).toBe(false);
    expect(NOT_CONFIGURED_MESSAGE).toContain("GEMINI_API_KEY");
    expect(NOT_CONFIGURED_MESSAGE).toContain("OPENAI_API_KEY");
    expect(NOT_CONFIGURED_MESSAGE).not.toMatch(/sk-|AIza/);
  });

  it("uses OpenAI when only OPENAI_API_KEY is set (existing behaviour)", () => {
    expect(getLlmConfig({ OPENAI_API_KEY: KEY })).toEqual({
      ok: true,
      provider: PROVIDERS.openai,
      apiKey: KEY,
      model: DEFAULT_OPENAI_MODEL,
    });
    expect(getLlmConfig({ OPENAI_API_KEY: KEY, OPENAI_MODEL: " my-model " })).toMatchObject({
      model: "my-model",
    });
  });

  it("uses Gemini when only GEMINI_API_KEY is set, with a configurable model", () => {
    expect(getLlmConfig({ GEMINI_API_KEY: "g-key" })).toEqual({
      ok: true,
      provider: PROVIDERS.gemini,
      apiKey: "g-key",
      model: DEFAULT_GEMINI_MODEL,
    });
    expect(getLlmConfig({ GEMINI_API_KEY: "g-key", GEMINI_MODEL: " gemini-x " })).toMatchObject({
      model: "gemini-x",
    });
  });

  it("refuses to guess when both keys are set, unless LLM_PROVIDER chooses", () => {
    const both = { GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" };
    const refused = getLlmConfig(both);
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.message).toContain("LLM_PROVIDER");
    expect(getLlmConfig({ ...both, LLM_PROVIDER: "gemini" })).toMatchObject({ ok: true, apiKey: "g" });
    expect(getLlmConfig({ ...both, LLM_PROVIDER: "OpenAI" })).toMatchObject({ ok: true, apiKey: "o" });
  });

  it("explains a bad or incomplete LLM_PROVIDER without leaking keys", () => {
    expect(getLlmConfig({ LLM_PROVIDER: "claude", GEMINI_API_KEY: "g" }).ok).toBe(false);
    const missing = getLlmConfig({ LLM_PROVIDER: "gemini", OPENAI_API_KEY: KEY });
    expect(missing.ok).toBe(false);
    expect(!missing.ok && missing.message).toContain("GEMINI_API_KEY");
    expect(JSON.stringify(missing)).not.toContain(KEY);
  });

  it("defines Gemini with Google's compatible base URL", () => {
    expect(PROVIDERS.gemini.baseUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai/");
    expect(DEFAULT_GEMINI_MODEL).toMatch(/flash-lite/);
  });
});

describe("createOpenAIClient", () => {
  it("sends a Chat Completions request and returns the text", async () => {
    const capture: { init?: RequestInit; url?: string } = {};
    const text = await client(fakeFetch(200, ok("hello"), capture)).complete({
      ...req,
      json: true,
      maxOutputTokens: 123,
    });
    expect(text).toBe("hello");
    expect(capture.url).toBe("https://api.openai.com/v1/chat/completions");
    const headers = capture.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(capture.init?.body as string);
    expect(body.model).toBe("test-model");
    expect(body.messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "usr" },
    ]);
    expect(body.max_completion_tokens).toBe(123);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(JSON.stringify(body)).not.toContain(KEY); // key only in the header
  });

  it("omits response_format for plain text requests", async () => {
    const capture: { init?: RequestInit } = {};
    await client(fakeFetch(200, ok("x"), capture)).complete(req);
    expect(JSON.parse(capture.init?.body as string).response_format).toBeUndefined();
  });

  const cases: [number, unknown, string][] = [
    [401, { error: { message: `Incorrect API key provided: ${KEY}`, code: "invalid_api_key" } }, "auth"],
    [429, { error: { code: "insufficient_quota", message: "quota" } }, "quota"],
    [429, { error: { code: "rate_limit_exceeded" } }, "rate_limit"],
    [404, { error: { code: "model_not_found" } }, "model"],
    [400, { error: { code: "unsupported_parameter" } }, "bad_request"],
    [503, {}, "server"],
  ];
  it.each(cases)("maps HTTP %s to %s without leaking provider text or the key", async (status, body, code) => {
    const error = await client(fakeFetch(status, body)).complete(req).catch((e) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error.code).toBe(code);
    expect(error.message).not.toContain(KEY);
    expect(error.message).not.toContain("sk-");
  });

  it("names the configured model and OPENAI_MODEL when the model is unavailable", async () => {
    const error = await client(fakeFetch(404, {}), "gpt-nope").complete(req).catch((e) => e);
    expect(error.message).toContain("gpt-nope");
    expect(error.message).toContain("OPENAI_MODEL");
  });

  it("reports truncated answers", async () => {
    const error = await client(fakeFetch(200, ok("partial", "length"))).complete(req).catch((e) => e);
    expect(error.code).toBe("truncated");
  });

  it("reports empty or refused answers", async () => {
    const empty = await client(fakeFetch(200, ok(""))).complete(req).catch((e) => e);
    expect(empty.code).toBe("bad_response");
    const refused = await client(
      fakeFetch(200, { choices: [{ finish_reason: "stop", message: { content: null, refusal: "no" } }] }),
    ).complete(req).catch((e) => e);
    expect(refused.message).toMatch(/declined/);
  });

  it("maps network failures, timeouts and cancellation", async () => {
    const boom = (async () => {
      throw new TypeError(`fetch failed for ${KEY}`);
    }) as typeof fetch;
    const net = await client(boom).complete(req).catch((e) => e);
    expect(net.code).toBe("network");
    expect(net.message).not.toContain(KEY);

    const slow = ((_u: unknown, init?: RequestInit) =>
      new Promise((_r, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    const timeout = await createOpenAIClient({ apiKey: KEY, model: "m", fetchImpl: slow, timeoutMs: 20 })
      .complete(req)
      .catch((e) => e);
    expect(timeout.code).toBe("timeout");

    const controller = new AbortController();
    const pending = createOpenAIClient({ apiKey: KEY, model: "m", fetchImpl: slow, timeoutMs: 5000 })
      .complete({ ...req, signal: controller.signal })
      .catch((e) => e);
    controller.abort();
    expect((await pending).code).toBe("aborted");
  });
});
