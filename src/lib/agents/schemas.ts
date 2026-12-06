import type {
  AgentId,
  DesignSpec,
  ProjectPlan,
  QaReport,
} from "./types";

/** The model's output did not satisfy the agent's contract. Message is user-safe. */
export class AgentOutputError extends Error {
  readonly agent: AgentId;
  constructor(agent: AgentId, message: string) {
    super(message);
    this.name = "AgentOutputError";
    this.agent = agent;
  }
}

type Obj = Record<string, unknown>;

export function parseJsonObject(agent: AgentId, raw: string): Obj {
  let text = raw.trim();
  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) text = fence[1];
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // Some providers add a sentence around the JSON: try the outermost braces.
    const first = text.indexOf("{");
    const last = text.lastIndexOf("}");
    try {
      if (first === -1 || last <= first) throw new Error("no object");
      value = JSON.parse(text.slice(first, last + 1));
    } catch {
      throw new AgentOutputError(agent, "returned text that is not valid JSON.");
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AgentOutputError(agent, "did not return a JSON object.");
  }
  return value as Obj;
}

const str = (value: unknown, max = 2000): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function required(agent: AgentId, obj: Obj, key: string, max = 2000): string {
  const value = str(obj[key], max);
  if (!value) throw new AgentOutputError(agent, `is missing "${key}".`);
  return value;
}

function strList(value: unknown, maxItems = 12, maxLen = 300): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => str(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

/** Accepts objects or bare strings (used as `primaryKey`). */
function objList(value: unknown, primaryKey: string, maxItems = 12): Obj[] {
  if (!Array.isArray(value)) return [];
  const out: Obj[] = [];
  for (const item of value.slice(0, maxItems)) {
    if (typeof item === "string" && item.trim()) out.push({ [primaryKey]: item });
    else if (item && typeof item === "object" && !Array.isArray(item))
      out.push(item as Obj);
  }
  return out;
}

function slug(text: string, fallback: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || fallback;
}

const CSS_COLOR =
  /^(#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%/a-z]+\)|[a-z]{3,20})$/i;

function color(value: unknown, fallback: string): string {
  const s = str(value, 40);
  return CSS_COLOR.test(s) ? s : fallback;
}

export function parsePlan(raw: string): ProjectPlan {
  const o = parseJsonObject("manager", raw);
  const audience = Array.isArray(o.targetAudience)
    ? strList(o.targetAudience, 6).join(", ")
    : str(o.targetAudience);
  if (!audience) throw new AgentOutputError("manager", 'is missing "targetAudience".');

  const pages = objList(o.pages, "name", 5).map((p) => ({
    name: str(p.name, 80) || "Page",
    purpose: str(p.purpose, 300),
  }));
  if (pages.length === 0) throw new AgentOutputError("manager", 'is missing "pages".');

  const sections = objList(o.sections, "title", 10).map((s, i) => {
    const title = str(s.title, 80) || `Section ${i + 1}`;
    return {
      id: slug(str(s.id, 40) || title, `section-${i + 1}`),
      title,
      purpose: str(s.purpose, 300),
    };
  });
  if (sections.length < 3)
    throw new AgentOutputError("manager", 'must list at least 3 "sections".');

  return {
    siteName: required("manager", o, "siteName", 80),
    siteType: str(o.siteType, 80) || "website",
    language: str(o.language, 20) || "en",
    direction: str(o.direction, 3).toLowerCase() === "rtl" ? "rtl" : "ltr",
    purpose: required("manager", o, "purpose"),
    targetAudience: audience,
    tone: str(o.tone, 200),
    pages,
    sections,
    features: strList(o.features, 8),
  };
}

export function parseDesign(raw: string, plan: ProjectPlan): DesignSpec {
  const o = parseJsonObject("designer", raw);
  const p = (o.palette && typeof o.palette === "object" ? o.palette : {}) as Obj;
  const background = color(p.background, "#ffffff");
  const text = color(p.text, "#111827");
  const primary = color(p.primary, "#2563eb");

  const sections = objList(o.sections, "title", 10).map((s, i) => {
    const title = str(s.title, 80) || plan.sections[i]?.title || `Section ${i + 1}`;
    return {
      id: slug(str(s.id, 40) || title, `section-${i + 1}`),
      title,
      headline: str(s.headline, 200) || title,
      body: str(s.body, 1500),
      items: objList(s.items, "title", 8).map((it) => ({
        title: str(it.title, 120),
        text: str(it.text, 500),
      })),
      cta: str(s.cta, 80),
    };
  });
  if (sections.length < 3)
    throw new AgentOutputError("designer", 'must write content for at least 3 "sections".');

  const typography = (o.typography && typeof o.typography === "object"
    ? o.typography
    : {}) as Obj;
  const system = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

  return {
    siteName: str(o.siteName, 80) || plan.siteName,
    tagline: str(o.tagline, 200),
    styleSummary: required("designer", o, "styleSummary", 600),
    palette: {
      background,
      surface: color(p.surface, background),
      text,
      mutedText: color(p.mutedText, text),
      primary,
      primaryText: color(p.primaryText, "#ffffff"),
      accent: color(p.accent, primary),
    },
    typography: {
      headingFont: str(typography.headingFont, 120) || system,
      bodyFont: str(typography.bodyFont, 120) || system,
    },
    layout: required("designer", o, "layout", 800),
    navigation: strList(o.navigation, 8, 40),
    sections,
  };
}

export function parseQa(raw: string): QaReport {
  const o = parseJsonObject("qa", raw);
  const issues = objList(o.issues, "description", 12)
    .map((i) => {
      const sev = str(i.severity, 10).toLowerCase();
      return {
        severity: (sev === "high" || sev === "medium" ? sev : "low") as
          | "high"
          | "medium"
          | "low",
        description: str(i.description, 400),
      };
    })
    .filter((i) => i.description);

  const verdictRaw = str(o.verdict, 20).toLowerCase();
  let fix = str(o.fixInstructions, 2000) || null;
  if (!fix) {
    const blocking = issues.filter((i) => i.severity !== "low");
    if (verdictRaw === "needs_fix" && blocking.length > 0) {
      fix = blocking.map((i, n) => `${n + 1}. ${i.description}`).join("\n");
    }
  }
  const verdict = verdictRaw === "needs_fix" && fix ? "needs_fix" : "pass";

  return {
    verdict,
    summary: required("qa", o, "summary", 600),
    issues,
    fixInstructions: verdict === "needs_fix" ? fix : null,
  };
}
