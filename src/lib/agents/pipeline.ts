import {
  runDesigner,
  runDeveloper,
  runDeveloperRevision,
  runManager,
  runQa,
} from "./agents";
import { LlmError, type LlmClient } from "./llm";
import { AgentOutputError } from "./schemas";
import { checkHtml } from "./static-checks";
import {
  AGENT_INFO,
  type AgentId,
  type PipelineEvent,
  type PipelineResult,
} from "./types";

/** A stage failed; `message` is safe to show the user. */
export class PipelineError extends Error {
  readonly agent: AgentId;
  readonly code?: string;
  constructor(agent: AgentId, message: string, code?: string) {
    super(message);
    this.name = "PipelineError";
    this.agent = agent;
    this.code = code;
  }
}

function toPipelineError(agent: AgentId, error: unknown): Error {
  if (error instanceof LlmError) {
    return error.code === "aborted"
      ? error
      : new PipelineError(agent, error.message, error.code);
  }
  if (error instanceof AgentOutputError) {
    return new PipelineError(
      agent,
      `${AGENT_INFO[agent].label} ${error.message} Please try again.`,
      "bad_output",
    );
  }
  return new PipelineError(agent, "Unexpected error. Please try again.", "unknown");
}

const kb = (text: string) => `${(text.length / 1024).toFixed(1)} KB`;

/**
 * Runs the four agents in order. Each stage is a separate LLM call with its own
 * system prompt, and receives the previous stage's real output.
 * Events are emitted as each stage actually starts and finishes.
 */
export async function runPipeline(
  llm: LlmClient,
  userIdea: string,
  emit: (event: PipelineEvent) => void,
  signal?: AbortSignal,
): Promise<PipelineResult> {
  async function stage<T>(
    agent: AgentId,
    work: () => Promise<T>,
    describe: (value: T) => { summary: string; detail?: unknown },
  ): Promise<T> {
    emit({ type: "agent", agent, status: "running" });
    const started = Date.now();
    try {
      const value = await work();
      emit({
        type: "agent",
        agent,
        status: "done",
        durationMs: Date.now() - started,
        ...describe(value),
      });
      return value;
    } catch (error) {
      const mapped = toPipelineError(agent, error);
      if (mapped instanceof PipelineError) {
        emit({
          type: "agent",
          agent,
          status: "error",
          summary: mapped.message,
          durationMs: Date.now() - started,
        });
      }
      throw mapped;
    }
  }

  const plan = await stage(
    "manager",
    () => runManager(llm, userIdea, signal),
    (p) => ({
      summary: `Planned "${p.siteName}" for ${p.targetAudience}: ${p.pages.length} page(s), ${p.sections.length} sections, ${p.features.length} features.`,
      detail: p,
    }),
  );

  const design = await stage(
    "designer",
    () => runDesigner(llm, { idea: userIdea, plan }, signal),
    (d) => ({
      summary: `${d.styleSummary} Wrote content for ${d.sections.length} sections.`,
      detail: d,
    }),
  );

  let html = await stage(
    "developer",
    () => runDeveloper(llm, { idea: userIdea, plan, design }, signal),
    (h) => ({
      summary: `Generated a standalone index.html (${kb(h)}).`,
      detail: { bytes: h.length, lines: h.split("\n").length },
    }),
  );

  const staticFindings = checkHtml(html);
  const qa = await stage(
    "qa",
    () => runQa(llm, { idea: userIdea, plan, design, html, staticFindings }, signal),
    (r) => ({
      summary:
        r.verdict === "needs_fix"
          ? `Found ${r.issues.length} issue(s) and requested one correction from the developer. ${r.summary}`
          : `Passed review. ${r.summary}`,
      detail: { ...r, staticFindings },
    }),
  );

  let revised = false;
  if (qa.verdict === "needs_fix" && qa.fixInstructions) {
    const fixInstructions = qa.fixInstructions;
    emit({
      type: "agent",
      agent: "developer",
      status: "running",
      summary: "Applying the QA agent's correction…",
    });
    const started = Date.now();
    try {
      html = await runDeveloperRevision(
        llm,
        { idea: userIdea, plan, design, html, fixInstructions },
        signal,
      );
      revised = true;
      emit({
        type: "agent",
        agent: "developer",
        status: "done",
        durationMs: Date.now() - started,
        summary: `Applied the QA correction and regenerated index.html (${kb(html)}).`,
        detail: { bytes: html.length, lines: html.split("\n").length, fixInstructions },
      });
    } catch (error) {
      const mapped = toPipelineError("developer", error);
      if (!(mapped instanceof PipelineError)) throw mapped; // cancelled
      // The first version is still a valid site: keep it and say so honestly.
      emit({
        type: "agent",
        agent: "developer",
        status: "done",
        durationMs: Date.now() - started,
        summary: `The QA correction could not be applied (${mapped.message}) so the first version was kept.`,
      });
    }
  }

  const finalFindings = revised ? checkHtml(html) : staticFindings;
  emit({ type: "complete", html, revised });
  return { plan, design, html, qa, staticFindings: finalFindings, revised };
}
