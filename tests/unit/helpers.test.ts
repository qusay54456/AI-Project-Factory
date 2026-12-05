import { describe, expect, it } from "vitest";
import { createNdjsonParser } from "../../src/lib/agents/ndjson";
import { buildPreviewDocument } from "../../src/lib/agents/preview";
import { checkHtml, extractHtmlDocument } from "../../src/lib/agents/static-checks";
import type { PipelineEvent } from "../../src/lib/agents/types";
import { deriveProjectName } from "../../src/lib/projects/name";
import { HTML } from "./fixtures";

describe("checkHtml", () => {
  it("accepts a well-formed standalone page", () => {
    expect(checkHtml(HTML).filter((f) => f.severity !== "low")).toEqual([]);
  });

  it("flags external resources, missing viewport and truncation", () => {
    const bad = `<html><head><script src="https://cdn.example.com/x.js"></script></head><body><h1>x</h1>`;
    const messages = checkHtml(bad).map((f) => f.message).join("\n");
    expect(messages).toMatch(/external resource/);
    expect(messages).toMatch(/viewport/);
    expect(messages).toMatch(/not closed/);
    expect(messages).toMatch(/very short/);
  });

  it("flags CSS imports and url() to remote hosts", () => {
    expect(checkHtml(`${HTML}<style>@import "x.css"</style>`).some((f) => /external/.test(f.message))).toBe(true);
    expect(
      checkHtml(`${HTML}<style>a{background:url(https://x.test/a.png)}</style>`).some((f) => /external/.test(f.message)),
    ).toBe(true);
  });
});

describe("extractHtmlDocument", () => {
  it("returns null without a closing </html>", () => {
    expect(extractHtmlDocument("<!doctype html><html><body>hi")).toBeNull();
    expect(extractHtmlDocument("no html here")).toBeNull();
  });
});

describe("buildPreviewDocument", () => {
  it("injects a restrictive CSP as the first thing in <head>", () => {
    const doc = buildPreviewDocument(HTML);
    expect(doc).toMatch(/<head[^>]*><meta http-equiv="Content-Security-Policy"/);
    expect(doc).toContain("default-src 'none'");
    expect(doc).not.toMatch(/connect-src/); // falls back to default-src 'none'
  });

  it("still works when there is no <head>", () => {
    expect(buildPreviewDocument("<p>x</p>").startsWith("<meta http-equiv")).toBe(true);
  });

  it("does not modify the original HTML string", () => {
    const copy = `${HTML}`;
    buildPreviewDocument(HTML);
    expect(HTML).toBe(copy);
  });
});

describe("createNdjsonParser", () => {
  it("reassembles events split across chunks and ignores bad lines", () => {
    const got: PipelineEvent[] = [];
    const p = createNdjsonParser((e) => got.push(e));
    p.feed('{"type":"project","id":"1","na');
    p.feed('me":"A"}\nnot json\n{"type":"error","message":"x"}');
    expect(got).toHaveLength(1);
    p.flush();
    expect(got.map((e) => e.type)).toEqual(["project", "error"]);
  });
});

describe("deriveProjectName", () => {
  it("uses the first line and truncates long ideas", () => {
    expect(deriveProjectName("  Bakery site\nmore")).toBe("Bakery site");
    const long = deriveProjectName("x".repeat(200));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("…")).toBe(true);
    expect(deriveProjectName("   ")).toBe("Untitled website");
  });
});
