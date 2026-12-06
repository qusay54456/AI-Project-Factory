import { describe, expect, it } from "vitest";
import { getDemoRedirect, isDemoMode } from "../../src/lib/demo";
import { createPipelineStream, parseIdea } from "../../src/lib/agents/stream";
import { LlmError } from "../../src/lib/agents/llm";
import type { PipelineEvent } from "../../src/lib/agents/types";
import { HTML, IDEA, scriptedLlm } from "./fixtures";

describe("isDemoMode: cannot be switched on in production", () => {
  it("is on only for DEMO_MODE=true in development outside Vercel", () => {
    expect(isDemoMode({ DEMO_MODE: "true", NODE_ENV: "development" })).toBe(true);
  });

  it.each([
    ["flag missing", { NODE_ENV: "development" }],
    ["flag not exactly 'true'", { DEMO_MODE: "1", NODE_ENV: "development" }],
    ["production build", { DEMO_MODE: "true", NODE_ENV: "production" }],
    ["test env", { DEMO_MODE: "true", NODE_ENV: "test" }],
    ["NODE_ENV unset", { DEMO_MODE: "true" }],
    ["Vercel", { DEMO_MODE: "true", NODE_ENV: "development", VERCEL: "1" }],
    ["empty env", {}],
  ])("is off: %s", (_name, env) => {
    expect(isDemoMode(env)).toBe(false);
  });
});

describe("getDemoRedirect", () => {
  it.each(["/", "/dashboard", "/dashboard/x", "/login", "/signup", "/auth/confirm", "/auth/check-email"])(
    "%s goes to /demo",
    (path) => expect(getDemoRedirect(path)).toBe("/demo"),
  );
  it.each(["/demo", "/api/demo/generate", "/dashboardfoo", "/loginx"])("%s is left alone", (path) =>
    expect(getDemoRedirect(path)).toBeNull(),
  );
});

describe("parseIdea", () => {
  it("trims, and rejects short, long and non-string ideas", () => {
    expect(parseIdea({ idea: `  ${IDEA}  ` }, 2000)).toEqual({ ok: true, idea: IDEA });
    expect(parseIdea({ idea: "short" }, 2000).ok).toBe(false);
    expect(parseIdea({ idea: "x".repeat(50) }, 20).ok).toBe(false);
    expect(parseIdea({ idea: 5 }, 2000).ok).toBe(false);
    expect(parseIdea(null, 2000).ok).toBe(false);
  });
});

async function readEvents(stream: ReadableStream<Uint8Array>): Promise<PipelineEvent[]> {
  const text = await new Response(stream).text();
  return text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

describe("createPipelineStream (shared by the account and demo routes)", () => {
  it("streams the real agent events, then completes, then calls onFinish", async () => {
    const { llm, calls } = scriptedLlm();
    let finished = 0;
    const events = await readEvents(
      createPipelineStream({ llm, idea: IDEA, onFinish: () => finished++ }),
    );
    expect(calls.map((c) => c.agent)).toEqual(["manager", "designer", "developer", "qa"]);
    expect(events.filter((e) => e.type === "agent" && e.status === "running")).toHaveLength(4);
    expect(events.at(-1)).toEqual({ type: "complete", html: HTML, revised: false });
    expect(finished).toBe(1);
  });

  it("emits initial events first", async () => {
    const { llm } = scriptedLlm();
    const events = await readEvents(
      createPipelineStream({ llm, idea: IDEA, initialEvents: [{ type: "project", id: "1", name: "A" }] }),
    );
    expect(events[0]).toEqual({ type: "project", id: "1", name: "A" });
  });

  it("turns a failing agent into an error event and still calls onFinish", async () => {
    const { llm } = scriptedLlm({ manager: new LlmError("quota", "No credit left.") });
    let finished = 0;
    const events = await readEvents(
      createPipelineStream({ llm, idea: IDEA, onFinish: () => finished++ }),
    );
    expect(events.at(-1)).toEqual({ type: "error", agent: "manager", message: "No credit left." });
    expect(events.some((e) => e.type === "complete")).toBe(false);
    expect(finished).toBe(1);
  });
});
