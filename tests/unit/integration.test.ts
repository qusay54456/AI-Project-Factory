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
import { createOpenAIClient } from "../../src/lib/ai/openai";
import type { PipelineEvent } from "../../src/lib/agents/types";
import { DESIGN, HTML, IDEA, PLAN, QA_FIX } from "./fixtures";

// A local fake OpenAI server: the real HTTP client and the real pipeline run
// against it, so the whole request path is exercised without credits.
let server: Server;
let baseUrl = "";
const seen: { auth: string | undefined; system: string }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw);
      const system: string = body.messages[0].content;
      seen.push({ auth: req.headers.authorization, system });
      const reply =
        system === MANAGER_SYSTEM ? JSON.stringify(PLAN)
        : system === DESIGNER_SYSTEM ? JSON.stringify(DESIGN)
        : system === QA_SYSTEM ? JSON.stringify(QA_FIX)
        : system === DEVELOPER_SYSTEM ? HTML
        : system === DEVELOPER_REVISION_SYSTEM ? HTML.replace("</body>", "<p>fixed</p></body>")
        : "?";
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: reply } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("pipeline over the real HTTP client", () => {
  it("makes five authenticated calls (4 agents + 1 QA correction) in order", async () => {
    seen.length = 0;
    const llm = createOpenAIClient({ apiKey: "sk-test-fake", model: "m", baseUrl });
    const events: PipelineEvent[] = [];
    const result = await runPipeline(llm, IDEA, (e) => events.push(e));

    expect(seen.map((s) => s.system)).toEqual([
      MANAGER_SYSTEM,
      DESIGNER_SYSTEM,
      DEVELOPER_SYSTEM,
      QA_SYSTEM,
      DEVELOPER_REVISION_SYSTEM,
    ]);
    expect(seen.every((s) => s.auth === "Bearer sk-test-fake")).toBe(true);
    expect(result.revised).toBe(true);
    expect(result.html).toContain("<p>fixed</p>");
    expect(JSON.stringify(events)).not.toContain("sk-test-fake");
  });
});
