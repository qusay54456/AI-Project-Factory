import type { LlmClient } from "./llm";
import {
  DEVELOPER_REVISION_SYSTEM,
  DEVELOPER_SYSTEM,
  DESIGNER_SYSTEM,
  MANAGER_SYSTEM,
  QA_SYSTEM,
} from "./prompts";
import { AgentOutputError, parseDesign, parsePlan, parseQa } from "./schemas";
import { extractHtmlDocument } from "./static-checks";
import type {
  DesignSpec,
  ProjectPlan,
  QaReport,
  StaticFinding,
} from "./types";

const idea = (text: string) => `<user_idea>\n${text}\n</user_idea>`;
const json = (value: unknown) => JSON.stringify(value, null, 2);

/** Agent 1. */
export async function runManager(
  llm: LlmClient,
  userIdea: string,
  signal?: AbortSignal,
): Promise<ProjectPlan> {
  const reply = await llm.complete({
    system: MANAGER_SYSTEM,
    user: `Create the project plan for this website idea.\n\n${idea(userIdea)}`,
    json: true,
    maxOutputTokens: 2500,
    signal,
  });
  return parsePlan(reply);
}

/** Agent 2: receives the manager's plan. */
export async function runDesigner(
  llm: LlmClient,
  input: { idea: string; plan: ProjectPlan },
  signal?: AbortSignal,
): Promise<DesignSpec> {
  const reply = await llm.complete({
    system: DESIGNER_SYSTEM,
    user: `Original idea:\n${idea(input.idea)}\n\nProject plan from the Project Manager:\n${json(input.plan)}`,
    json: true,
    maxOutputTokens: 6000,
    signal,
  });
  return parseDesign(reply, input.plan);
}

function requireHtml(reply: string): string {
  const html = extractHtmlDocument(reply);
  if (!html) {
    throw new AgentOutputError(
      "developer",
      "did not return a complete HTML document.",
    );
  }
  return html;
}

/** Agent 3: receives the plan and the design specification. */
export async function runDeveloper(
  llm: LlmClient,
  input: { idea: string; plan: ProjectPlan; design: DesignSpec },
  signal?: AbortSignal,
): Promise<string> {
  const reply = await llm.complete({
    system: DEVELOPER_SYSTEM,
    user: `Original idea:\n${idea(input.idea)}\n\nProject plan:\n${json(input.plan)}\n\nDesign specification:\n${json(input.design)}\n\nBuild index.html now.`,
    maxOutputTokens: 16000,
    signal,
  });
  return requireHtml(reply);
}

/** Agent 3 again, for the single QA correction. */
export async function runDeveloperRevision(
  llm: LlmClient,
  input: {
    idea: string;
    plan: ProjectPlan;
    design: DesignSpec;
    html: string;
    fixInstructions: string;
  },
  signal?: AbortSignal,
): Promise<string> {
  const reply = await llm.complete({
    system: DEVELOPER_REVISION_SYSTEM,
    user: `Original idea:\n${idea(input.idea)}\n\nProject plan:\n${json(input.plan)}\n\nDesign specification:\n${json(input.design)}\n\nQA correction list:\n${input.fixInstructions}\n\nYour previous index.html:\n${input.html}\n\nReturn the corrected full index.html.`,
    maxOutputTokens: 16000,
    signal,
  });
  return requireHtml(reply);
}

/** Agent 4: reviews the generated HTML against the idea and requirements. */
export async function runQa(
  llm: LlmClient,
  input: {
    idea: string;
    plan: ProjectPlan;
    design: DesignSpec;
    html: string;
    staticFindings: StaticFinding[];
  },
  signal?: AbortSignal,
): Promise<QaReport> {
  const reply = await llm.complete({
    system: QA_SYSTEM,
    user: `Original idea:\n${idea(input.idea)}\n\nProject plan:\n${json(input.plan)}\n\nDesign specification:\n${json(input.design)}\n\nstaticFindings:\n${json(input.staticFindings)}\n\nGenerated index.html:\n${input.html}`,
    json: true,
    maxOutputTokens: 2500,
    signal,
  });
  return parseQa(reply);
}
