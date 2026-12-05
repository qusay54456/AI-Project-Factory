import { describe, expect, it } from "vitest";
import { LlmError } from "../../src/lib/agents/llm";
import { PipelineError, runPipeline } from "../../src/lib/agents/pipeline";
import type { PipelineEvent } from "../../src/lib/agents/types";
import { HTML, IDEA, QA_FIX, scriptedLlm } from "./fixtures";

function collect() {
  const events: PipelineEvent[] = [];
  return { events, emit: (e: PipelineEvent) => events.push(e) };
}
const agentEvents = (events: PipelineEvent[]) =>
  events.flatMap((e) => (e.type === "agent" ? [`${e.agent}:${e.status}`] : []));

describe("runPipeline: happy path (QA passes)", () => {
  it("runs the four agents in order with one call each", async () => {
    const { llm, calls } = scriptedLlm();
    const { events, emit } = collect();
    const result = await runPipeline(llm, IDEA, emit);

    expect(calls.map((c) => c.agent)).toEqual(["manager", "designer", "developer", "qa"]);
    expect(agentEvents(events)).toEqual([
      "manager:running",
      "manager:done",
      "designer:running",
      "designer:done",
      "developer:running",
      "developer:done",
      "qa:running",
      "qa:done",
    ]);
    expect(result.revised).toBe(false);
    expect(result.html).toBe(HTML);
    const last = events.at(-1);
    expect(last).toEqual({ type: "complete", html: HTML, revised: false });
  });

  it("passes each stage's real output to the next stage", async () => {
    const { llm, calls } = scriptedLlm();
    await runPipeline(llm, IDEA, () => {});
    expect(calls[1].user).toContain("Golden Crust"); // designer saw the plan
    expect(calls[1].user).toContain("Neighbourhood families");
    expect(calls[2].user).toContain("Fresh bread daily"); // developer saw the design
    expect(calls[2].user).toContain("Neighbourhood families"); // ...and the plan
    expect(calls[3].user).toContain("<title>Golden Crust</title>"); // qa saw the html
  });

  it("describes each agent from its actual output", async () => {
    const { llm } = scriptedLlm();
    const { events, emit } = collect();
    await runPipeline(llm, IDEA, emit);
    const done = events.filter((e) => e.type === "agent" && e.status === "done");
    expect(done[0]).toMatchObject({ agent: "manager" });
    expect((done[0] as { summary: string }).summary).toContain("3 sections");
    expect((done[2] as { summary: string }).summary).toContain("KB");
  });
});

describe("runPipeline: QA requests one correction", () => {
  it("asks the developer once, uses the corrected HTML, and does not loop", async () => {
    const { llm, calls } = scriptedLlm({ qa: JSON.stringify(QA_FIX) });
    const { events, emit } = collect();
    const result = await runPipeline(llm, IDEA, emit);

    expect(calls.map((c) => c.agent)).toEqual([
      "manager",
      "designer",
      "developer",
      "qa",
      "revision",
    ]);
    expect(calls[4].user).toContain(QA_FIX.fixInstructions);
    expect(result.revised).toBe(true);
    expect(result.html).toContain("Thanks!");
    expect(agentEvents(events)).toEqual([
      "manager:running",
      "manager:done",
      "designer:running",
      "designer:done",
      "developer:running",
      "developer:done",
      "qa:running",
      "qa:done",
      "developer:running",
      "developer:done",
    ]);
    expect(events.at(-1)).toMatchObject({ type: "complete", revised: true });
  });

  it("keeps the first version if the correction fails, and says so", async () => {
    const { llm } = scriptedLlm({
      qa: JSON.stringify(QA_FIX),
      revision: new LlmError("timeout", "The AI provider took too long to answer. Please try again."),
    });
    const { events, emit } = collect();
    const result = await runPipeline(llm, IDEA, emit);
    expect(result.revised).toBe(false);
    expect(result.html).toBe(HTML);
    const lastDev = events.filter((e) => e.type === "agent" && e.agent === "developer").at(-1);
    expect((lastDev as { summary: string }).summary).toMatch(/first version was kept/);
  });

  it("keeps the first version if the correction is not valid HTML", async () => {
    const { llm } = scriptedLlm({ qa: JSON.stringify(QA_FIX), revision: "Sorry, I cannot." });
    const result = await runPipeline(llm, IDEA, () => {});
    expect(result.revised).toBe(false);
    expect(result.html).toBe(HTML);
  });
});

describe("runPipeline: failures", () => {
  it("stops at the failing agent and never calls later agents", async () => {
    const { llm, calls } = scriptedLlm({ designer: "not json" });
    const { events, emit } = collect();
    await expect(runPipeline(llm, IDEA, emit)).rejects.toBeInstanceOf(PipelineError);
    expect(calls.map((c) => c.agent)).toEqual(["manager", "designer"]);
    expect(agentEvents(events)).toEqual([
      "manager:running",
      "manager:done",
      "designer:running",
      "designer:error",
    ]);
    expect(events.some((e) => e.type === "complete")).toBe(false);
  });

  it("reports provider errors with the safe message and the right agent", async () => {
    const { llm } = scriptedLlm({
      developer: new LlmError("quota", "The AI provider account has no remaining credit or quota."),
    });
    const { events, emit } = collect();
    const error = await runPipeline(llm, IDEA, emit).catch((e) => e);
    expect(error).toBeInstanceOf(PipelineError);
    expect(error.agent).toBe("developer");
    expect(error.code).toBe("quota");
    expect(events.at(-1)).toMatchObject({ agent: "developer", status: "error" });
  });

  it("propagates cancellation without reporting an agent failure", async () => {
    const { llm } = scriptedLlm({ manager: new LlmError("aborted", "The request was cancelled.") });
    const { events, emit } = collect();
    const error = await runPipeline(llm, IDEA, emit).catch((e) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error.code).toBe("aborted");
    expect(agentEvents(events)).toEqual(["manager:running"]);
  });
});
