import type { StaticFinding } from "./types";

/**
 * Pulls a complete HTML document out of a model reply (which may wrap it in
 * code fences or add chatter). Returns null when there is no complete
 * document, e.g. because the reply was cut off before </html>.
 */
export function extractHtmlDocument(text: string): string | null {
  let t = text.trim();
  const fence = t.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fence && /<html|<!doctype/i.test(fence[1])) t = fence[1].trim();
  const start = t.search(/<!doctype html|<html[\s>]/i);
  if (start === -1) return null;
  const end = t.toLowerCase().lastIndexOf("</html>");
  if (end === -1 || end < start) return null;
  return t.slice(start, end + "</html>".length).trim();
}

/** Deterministic checks, run in code (not by a model) and shown to the QA agent. */
export function checkHtml(html: string): StaticFinding[] {
  const findings: StaticFinding[] = [];
  const add = (severity: StaticFinding["severity"], message: string) =>
    findings.push({ severity, message });

  if (!/^\s*<!doctype html/i.test(html)) add("medium", "Missing <!doctype html>.");
  if (!/<html[^>]*\blang\s*=/i.test(html)) add("medium", "The <html> tag has no lang attribute.");
  if (!/<meta[^>]+name=["']viewport["']/i.test(html))
    add("high", "Missing the responsive viewport meta tag.");
  if (!/<title>[^<]+<\/title>/i.test(html)) add("medium", "Missing or empty <title>.");
  if (!/<body[\s>]/i.test(html) || !/<\/body>/i.test(html))
    add("high", "The <body> element is missing or not closed (possibly truncated).");
  if (!/<h1[\s>]/i.test(html)) add("low", "No <h1> heading found.");
  if (!/<(nav|header)[\s>]/i.test(html)) add("low", "No <nav> or <header> found.");
  if (html.length < 1500) add("high", "The document is very short for a full website.");
  if (
    /<(script|link|img|iframe|source|video|audio)\b[^>]*\b(?:src|href)\s*=\s*["'](?:https?:)?\/\//i.test(
      html,
    ) ||
    /@import\s|url\(\s*["']?(?:https?:)?\/\//i.test(html)
  ) {
    add(
      "high",
      "References an external resource (CDN script, stylesheet, font or image). The site must be fully standalone.",
    );
  }
  if (/\b(lorem ipsum|dolor sit amet)\b/i.test(html)) add("medium", "Contains placeholder lorem ipsum text.");
  return findings;
}
