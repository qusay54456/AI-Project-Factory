/**
 * Shared contracts for the four-agent website generator.
 *
 * Pure types and constants only, so client components can import this file.
 */

export type AgentId = "manager" | "designer" | "developer" | "qa";

export const AGENT_ORDER: readonly AgentId[] = [
  "manager",
  "designer",
  "developer",
  "qa",
];

export const AGENT_INFO: Record<AgentId, { label: string; role: string }> = {
  manager: {
    label: "Project Manager",
    role: "Turns the idea into a structured plan",
  },
  designer: {
    label: "UI/UX & Content Designer",
    role: "Defines the visual style, layout and website content",
  },
  developer: {
    label: "Frontend Developer",
    role: "Writes the complete index.html",
  },
  qa: {
    label: "QA Testing Agent",
    role: "Reviews the site and may request one correction",
  },
};

export type AgentStatus = "pending" | "running" | "done" | "error";

/** Agent 1 output. */
export type ProjectPlan = {
  siteName: string;
  siteType: string;
  /** BCP-47 language tag of the site content, e.g. "en" or "ar". */
  language: string;
  direction: "ltr" | "rtl";
  purpose: string;
  targetAudience: string;
  tone: string;
  pages: { name: string; purpose: string }[];
  sections: { id: string; title: string; purpose: string }[];
  features: string[];
};

/** Agent 2 output. */
export type DesignSpec = {
  siteName: string;
  tagline: string;
  styleSummary: string;
  palette: {
    background: string;
    surface: string;
    text: string;
    mutedText: string;
    primary: string;
    primaryText: string;
    accent: string;
  };
  typography: { headingFont: string; bodyFont: string };
  layout: string;
  navigation: string[];
  sections: {
    id: string;
    title: string;
    headline: string;
    body: string;
    items: { title: string; text: string }[];
    cta: string;
  }[];
};

export type QaIssue = {
  severity: "high" | "medium" | "low";
  description: string;
};

/** Agent 4 output. */
export type QaReport = {
  verdict: "pass" | "needs_fix";
  summary: string;
  issues: QaIssue[];
  /** Concrete instructions for the developer; null when nothing must change. */
  fixInstructions: string | null;
};

export type StaticFinding = {
  severity: "high" | "medium" | "low";
  message: string;
};

export type PipelineResult = {
  plan: ProjectPlan;
  design: DesignSpec;
  html: string;
  qa: QaReport;
  staticFindings: StaticFinding[];
  /** True when the developer applied a QA correction to the final HTML. */
  revised: boolean;
};

/** Events streamed from the server to the dashboard (one JSON per line). */
export type PipelineEvent =
  | { type: "project"; id: string; name: string }
  | {
      type: "agent";
      agent: AgentId;
      status: AgentStatus;
      summary?: string;
      /** The agent's real structured output, shown on request. */
      detail?: unknown;
      durationMs?: number;
    }
  | { type: "complete"; html: string; revised: boolean }
  | { type: "error"; agent?: AgentId; message: string };
