import type { LlmClient, LlmRequest } from "../../src/lib/agents/llm";
import {
  DESIGNER_SYSTEM,
  DEVELOPER_REVISION_SYSTEM,
  DEVELOPER_SYSTEM,
  MANAGER_SYSTEM,
  QA_SYSTEM,
} from "../../src/lib/agents/prompts";

export const IDEA = "A landing page for a small bakery called Golden Crust with a menu and contact form.";

export const PLAN = {
  siteName: "Golden Crust",
  siteType: "small business landing page",
  language: "en",
  direction: "ltr",
  purpose: "Attract local customers to the bakery",
  targetAudience: "Neighbourhood families",
  tone: "warm",
  pages: [{ name: "Home", purpose: "Everything on one page" }],
  sections: [
    { id: "hero", title: "Welcome", purpose: "Hook" },
    { id: "menu", title: "Menu", purpose: "Show products" },
    { id: "contact", title: "Contact", purpose: "Get in touch" },
  ],
  features: ["Mobile menu", "Contact form confirmation"],
};

export const DESIGN = {
  siteName: "Golden Crust",
  tagline: "Baked fresh every morning",
  styleSummary: "Warm, friendly and rustic.",
  palette: {
    background: "#fff8f0",
    surface: "#ffffff",
    text: "#2b1d12",
    mutedText: "#6b5444",
    primary: "#b45309",
    primaryText: "#ffffff",
    accent: "#f59e0b",
  },
  typography: { headingFont: "Georgia, serif", bodyFont: "system-ui, sans-serif" },
  layout: "Single column with a sticky header",
  navigation: ["Welcome", "Menu", "Contact"],
  sections: [
    { id: "hero", title: "Welcome", headline: "Fresh bread daily", body: "Come in.", items: [], cta: "See the menu" },
    { id: "menu", title: "Menu", headline: "Our bakes", body: "", items: [{ title: "Sourdough", text: "Slow fermented" }], cta: "" },
    { id: "contact", title: "Contact", headline: "Say hello", body: "Write to us.", items: [], cta: "Send" },
  ],
};

export const HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Golden Crust</title><style>body{font-family:system-ui}${"/* pad */".repeat(200)}</style></head>
<body><header><nav><a href="#menu">Menu</a></nav></header><h1>Golden Crust</h1>
<section id="menu"><h2>Menu</h2></section><section id="contact"><h2>Contact</h2></section>
<script>document.title="Golden Crust"</script></body></html>`;

export const QA_PASS = {
  verdict: "pass",
  summary: "All planned sections are present.",
  issues: [{ severity: "low", description: "Could add more detail." }],
  fixInstructions: null,
};

export const QA_FIX = {
  verdict: "needs_fix",
  summary: "The contact form has no confirmation.",
  issues: [{ severity: "high", description: "Contact form shows no confirmation message." }],
  fixInstructions: "1. Show an on-page confirmation after the contact form is submitted.",
};

export type ScriptedReplies = Partial<{
  manager: string | Error;
  designer: string | Error;
  developer: string | Error;
  revision: string | Error;
  qa: string | Error;
}>;

/** Fake provider: picks the reply from the system prompt and records every call. */
export function scriptedLlm(replies: ScriptedReplies = {}) {
  const calls: (LlmRequest & { agent: keyof ScriptedReplies })[] = [];
  const defaults = {
    manager: JSON.stringify(PLAN),
    designer: JSON.stringify(DESIGN),
    developer: HTML,
    revision: HTML.replace("Golden Crust</h1>", "Golden Crust</h1><p>Thanks!</p>"),
    qa: JSON.stringify(QA_PASS),
  };
  const llm: LlmClient = {
    async complete(request) {
      const agent: keyof ScriptedReplies =
        request.system === MANAGER_SYSTEM
          ? "manager"
          : request.system === DESIGNER_SYSTEM
            ? "designer"
            : request.system === DEVELOPER_SYSTEM
              ? "developer"
              : request.system === DEVELOPER_REVISION_SYSTEM
                ? "revision"
                : request.system === QA_SYSTEM
                  ? "qa"
                  : (() => {
                      throw new Error("unknown system prompt");
                    })();
      calls.push({ ...request, agent });
      const reply = replies[agent] ?? defaults[agent];
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  return { llm, calls };
}
