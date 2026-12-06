import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runPipeline } from "../../src/lib/agents/pipeline";
import {
  DESIGNER_SYSTEM,
  DEVELOPER_REVISION_SYSTEM,
  DEVELOPER_SYSTEM,
  MANAGER_SYSTEM,
  QA_SYSTEM,
} from "../../src/lib/agents/prompts";
import { parseJsonObject } from "../../src/lib/agents/schemas";
import { createChatCompletionsClient } from "../../src/lib/ai/chat-client";
import { PROVIDERS } from "../../src/lib/ai/config";
import { DESIGN, HTML, IDEA, PLAN, QA_FIX } from "./fixtures";

const KEY = "AIzaSy-TEST-SECRET-0123456789";
const gemini = (fetchImpl: typeof fetch, model = "gemini-test") =>
  createChatCompletionsClient({ provider: PROVIDERS.gemini, apiKey: KEY, model, fetchImpl });

const reply = (content: string, finish = "stop") =>
  ({ choices: [{ finish_reason: finish, message: { content } }] });

function fake(status: number, body: unknown, capture?: { url?: string; init?: RequestInit }) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (capture) Object.assign(capture, { url: String(url), init });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}
const req = { system: "sys", user: "usr" };

describe("Gemini request format", () => {
  it("posts to Google's OpenAI-compatible endpoint with a Bearer key", async () => {
    const cap: { url?: string; init?: RequestInit } = {};
    const text = await gemini(fake(200, reply("hi"), cap)).complete(req);
    expect(text).toBe("hi");
    expect(cap.url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect((cap.init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(cap.init?.body as string).model).toBe("gemini-test");
  });

  it("uses max_tokens with thinking headroom, low reasoning, and no response_format", async () => {
    const cap: { init?: RequestInit } = {};
    await gemini(fake(200, reply("{}"), cap)).complete({ ...req, json: true, maxOutputTokens: 2500 });
    const body = JSON.parse(cap.init?.body as string);
    expect(body.max_tokens).toBe(2500 + PROVIDERS.gemini.outputHeadroom);
    expect(body.max_completion_tokens).toBeUndefined();
    expect(body.reasoning_effort).toBe("low");
    expect(body.response_format).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(KEY);
  });

  it("leaves the OpenAI request format unchanged", async () => {
    const cap: { init?: RequestInit } = {};
    const openai = createChatCompletionsClient({
      provider: PROVIDERS.openai, apiKey: "sk-x", model: "m", fetchImpl: fake(200, reply("{}"), cap),
    });
    await openai.complete({ ...req, json: true, maxOutputTokens: 100 });
    const body = JSON.parse(cap.init?.body as string);
    expect(body.max_completion_tokens).toBe(100);
    expect(body.max_tokens).toBeUndefined();
    expect(body.reasoning_effort).toBeUndefined();
    expect(body.response_format).toEqual({ type: "json_object" });
  });
});

describe("Gemini error mapping (messages never contain the key or Google's text)", () => {
  const cases: [string, number, unknown, string, RegExp][] = [
    ["invalid key arrives as 400", 400,
      [{ error: { code: 400, status: "INVALID_ARGUMENT", message: `API key not valid ${KEY}` } }], "auth", /GEMINI_API_KEY/],
    ["403 permission / free-tier eligibility", 403,
      [{ error: { code: 403, status: "PERMISSION_DENIED", message: "nope" } }], "auth", /free tier/],
    ["429 array body", 429,
      [{ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "quota" } }], "rate_limit", /midnight Pacific.*GEMINI_MODEL/],
    ["429 object body", 429, { error: { code: 429, status: "RESOURCE_EXHAUSTED" } }, "rate_limit", /free-tier limit/],
    ["unknown model", 404, [{ error: { code: 404, status: "NOT_FOUND" } }], "model", /"gemini-test".*GEMINI_MODEL/],
    ["other bad request", 400, [{ error: { code: 400, status: "INVALID_ARGUMENT", message: "bad field" } }], "bad_request", /GEMINI_MODEL/],
    ["server error", 503, {}, "server", /temporary/],
  ];
  it.each(cases)("%s", async (_n, status, body, code, text) => {
    const error = await gemini(fake(status, body)).complete(req).catch((e) => e);
    expect(error.code).toBe(code);
    expect(error.message).toMatch(text);
    expect(error.message).not.toContain(KEY);
    expect(error.message).not.toContain("AIza");
  });

  it("reports an answer cut off by the token cap", async () => {
    const error = await gemini(fake(200, reply("", "length"))).complete(req).catch((e) => e);
    expect(error.code).toBe("truncated");
  });
});

describe("tolerant JSON parsing (needed because Gemini is not sent response_format)", () => {
  it("accepts JSON with chatter or fences around it", () => {
    expect(parseJsonObject("manager", 'Here is the plan:\n{"a": 1}\nHope it helps!')).toEqual({ a: 1 });
    expect(parseJsonObject("manager", '```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });
  it("still rejects text without a JSON object", () => {
    expect(() => parseJsonObject("manager", "no json here")).toThrow(/not valid JSON/);
    expect(() => parseJsonObject("manager", "} backwards {")).toThrow(/not valid JSON/);
  });
});

describe("full pipeline through the Gemini client against a local fake server", () => {
  let server: Server;
  let baseUrl = "";
  const bodies: Record<string, unknown>[] = [];
  const paths: string[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw);
        bodies.push(body);
        paths.push(`${req.url} ${req.headers.authorization}`);
        const system: string = body.messages[0].content;
        const content =
          system === MANAGER_SYSTEM ? `Sure!\n${JSON.stringify(PLAN)}` // chatter around JSON
          : system === DESIGNER_SYSTEM ? JSON.stringify(DESIGN)
          : system === QA_SYSTEM ? JSON.stringify(QA_FIX)
          : system === DEVELOPER_SYSTEM ? HTML
          : system === DEVELOPER_REVISION_SYSTEM ? HTML.replace("</body>", "<p>fixed</p></body>")
          : "?";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(reply(content)));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1beta/openai/`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("runs all agents and the one correction using Gemini-format requests", async () => {
    const llm = createChatCompletionsClient({
      provider: PROVIDERS.gemini, apiKey: KEY, model: "gemini-test", baseUrl,
    });
    const result = await runPipeline(llm, IDEA, () => {});
    expect(result.revised).toBe(true);
    expect(result.html).toContain("<p>fixed</p>");
    expect(bodies).toHaveLength(5);
    expect(paths.every((p) => p === `/v1beta/openai/chat/completions Bearer ${KEY}`)).toBe(true);
    expect(bodies.every((b) => b.max_tokens && !b.max_completion_tokens && !b.response_format)).toBe(true);
    // developer calls ask for the large budget plus headroom
    expect(bodies[2].max_tokens).toBe(16000 + PROVIDERS.gemini.outputHeadroom);
  });
});
