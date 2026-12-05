import { describe, expect, it } from "vitest";
import {
  runDesigner,
  runDeveloper,
  runDeveloperRevision,
  runManager,
  runQa,
} from "../../src/lib/agents/agents";
import {
  DESIGNER_SYSTEM,
  DEVELOPER_SYSTEM,
  MANAGER_SYSTEM,
  QA_SYSTEM,
} from "../../src/lib/agents/prompts";
import { AgentOutputError, parsePlan } from "../../src/lib/agents/schemas";
import { checkHtml } from "../../src/lib/agents/static-checks";
import type { ProjectPlan, DesignSpec } from "../../src/lib/agents/types";
import {
  DESIGN,
  HTML,
  IDEA,
  PLAN,
  QA_FIX,
  QA_PASS,
  scriptedLlm,
} from "./fixtures";

const plan = PLAN as ProjectPlan;
const design = DESIGN as DesignSpec;

describe("the four system prompts are distinct", () => {
  it("are all different from each other", () => {
    const prompts = [MANAGER_SYSTEM, DESIGNER_SYSTEM, DEVELOPER_SYSTEM, QA_SYSTEM];
    expect(new Set(prompts).size).toBe(4);
  });
});

describe("Agent 1: Project Manager", () => {
  it("sends the idea as data and returns a validated plan", async () => {
    const { llm, calls } = scriptedLlm();
    const result = await runManager(llm, IDEA);
    expect(calls).toHaveLength(1);
    expect(calls[0].system).toBe(MANAGER_SYSTEM);
    expect(calls[0].user).toContain(`<user_idea>\n${IDEA}\n</user_idea>`);
    expect(calls[0].json).toBe(true);
    expect(result.siteName).toBe("Golden Crust");
    expect(result.pages.length).toBeGreaterThan(0);
    expect(result.sections.map((s) => s.id)).toEqual(["hero", "menu", "contact"]);
    expect(result.features).toHaveLength(2);
    expect(result.targetAudience).toBeTruthy();
  });

  it("rejects text that is not JSON", async () => {
    const { llm } = scriptedLlm({ manager: "Sure! Here is a plan" });
    await expect(runManager(llm, IDEA)).rejects.toBeInstanceOf(AgentOutputError);
  });

  it("rejects a plan with too few sections", () => {
    expect(() => parsePlan(JSON.stringify({ ...PLAN, sections: [PLAN.sections[0]] }))).toThrow(
      /at least 3/,
    );
  });

  it("accepts JSON wrapped in a code fence and normalises direction", () => {
    const parsed = parsePlan("```json\n" + JSON.stringify({ ...PLAN, direction: "RTL", language: "ar" }) + "\n```");
    expect(parsed.direction).toBe("rtl");
    expect(parsed.language).toBe("ar");
  });
});

describe("Agent 2: UI/UX and Content Designer", () => {
  it("receives the manager's plan and returns a validated design", async () => {
    const { llm, calls } = scriptedLlm();
    const result = await runDesigner(llm, { idea: IDEA, plan });
    expect(calls[0].system).toBe(DESIGNER_SYSTEM);
    expect(calls[0].user).toContain(JSON.stringify(plan, null, 2));
    expect(result.palette.primary).toBe("#b45309");
    expect(result.sections).toHaveLength(3);
    expect(result.sections[0].headline).toBe("Fresh bread daily");
  });

  it("replaces unusable colors with safe defaults instead of passing them on", async () => {
    const bad = { ...DESIGN, palette: { ...DESIGN.palette, primary: "red; background:url(x)" } };
    const { llm } = scriptedLlm({ designer: JSON.stringify(bad) });
    const result = await runDesigner(llm, { idea: IDEA, plan });
    expect(result.palette.primary).toBe("#2563eb");
  });

  it("rejects a design without enough sections", async () => {
    const { llm } = scriptedLlm({ designer: JSON.stringify({ ...DESIGN, sections: [] }) });
    await expect(runDesigner(llm, { idea: IDEA, plan })).rejects.toBeInstanceOf(AgentOutputError);
  });
});

describe("Agent 3: Frontend Developer", () => {
  it("receives plan and design and returns a complete HTML document", async () => {
    const { llm, calls } = scriptedLlm();
    const html = await runDeveloper(llm, { idea: IDEA, plan, design });
    expect(calls[0].system).toBe(DEVELOPER_SYSTEM);
    expect(calls[0].user).toContain(JSON.stringify(plan, null, 2));
    expect(calls[0].user).toContain(JSON.stringify(design, null, 2));
    expect(calls[0].json).toBeUndefined();
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.endsWith("</html>")).toBe(true);
  });

  it("strips code fences and chatter around the document", async () => {
    const { llm } = scriptedLlm({ developer: "Here you go:\n```html\n" + HTML + "\n```\nEnjoy!" });
    const html = await runDeveloper(llm, { idea: IDEA, plan, design });
    expect(html).toBe(HTML);
  });

  it("fails clearly when the reply is truncated or not HTML", async () => {
    const { llm } = scriptedLlm({ developer: HTML.replace("</html>", "") });
    await expect(runDeveloper(llm, { idea: IDEA, plan, design })).rejects.toThrow(
      /complete HTML document/,
    );
  });

  it("revision mode gets the QA instructions and the previous HTML", async () => {
    const { llm, calls } = scriptedLlm();
    await runDeveloperRevision(llm, {
      idea: IDEA,
      plan,
      design,
      html: HTML,
      fixInstructions: QA_FIX.fixInstructions,
    });
    expect(calls[0].agent).toBe("revision");
    expect(calls[0].user).toContain(QA_FIX.fixInstructions);
    expect(calls[0].user).toContain(HTML);
  });
});

describe("Agent 4: QA Testing", () => {
  it("receives the HTML, plan, design and static findings", async () => {
    const { llm, calls } = scriptedLlm();
    const findings = checkHtml(HTML);
    const report = await runQa(llm, { idea: IDEA, plan, design, html: HTML, staticFindings: findings });
    expect(calls[0].system).toBe(QA_SYSTEM);
    expect(calls[0].user).toContain(HTML);
    expect(calls[0].user).toContain("Golden Crust");
    expect(calls[0].user).toContain("staticFindings");
    expect(report.verdict).toBe("pass");
    expect(report.fixInstructions).toBeNull();
  });

  it("parses a needs_fix verdict with instructions", async () => {
    const { llm } = scriptedLlm({ qa: JSON.stringify(QA_FIX) });
    const report = await runQa(llm, { idea: IDEA, plan, design, html: HTML, staticFindings: [] });
    expect(report.verdict).toBe("needs_fix");
    expect(report.fixInstructions).toMatch(/confirmation/);
    expect(report.issues[0].severity).toBe("high");
  });

  it("builds instructions from issues when the model forgot them", async () => {
    const reply = { ...QA_FIX, fixInstructions: null };
    const { llm } = scriptedLlm({ qa: JSON.stringify(reply) });
    const report = await runQa(llm, { idea: IDEA, plan, design, html: HTML, staticFindings: [] });
    expect(report.verdict).toBe("needs_fix");
    expect(report.fixInstructions).toContain("Contact form shows no confirmation message.");
  });

  it("treats needs_fix with nothing actionable as a pass", async () => {
    const reply = { ...QA_PASS, verdict: "needs_fix" };
    const { llm } = scriptedLlm({ qa: JSON.stringify(reply) });
    const report = await runQa(llm, { idea: IDEA, plan, design, html: HTML, staticFindings: [] });
    expect(report.verdict).toBe("pass");
  });
});
