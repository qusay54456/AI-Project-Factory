import { describe, expect, it } from "vitest";
import { safeNextPath } from "../../src/lib/auth/safe-redirect";

describe("safeNextPath: accepts safe same-site paths", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/dashboard/projects", "/dashboard/projects"],
    ["/dashboard?tab=1", "/dashboard?tab=1"],
    ["/dashboard?tab=1#top", "/dashboard?tab=1#top"],
    ["/", "/"],
    // Looks like a login path but is a different page, so it is allowed.
    ["/loginfoo", "/loginfoo"],
    // Encoded slashes stay inside the path; they do not change the host.
    ["/%2F/evil.com", "/%2F/evil.com"],
  ])("keeps %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("safeNextPath: rejects anything that could leave the site", () => {
  it.each([
    ["absolute https URL", "https://evil.com"],
    ["absolute http URL", "http://evil.com/dashboard"],
    ["protocol-relative URL", "//evil.com"],
    ["triple slash", "///evil.com"],
    ["backslash after slash", "/\\evil.com"],
    ["backslash pair", "/\\/evil.com"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,<script>alert(1)</script>"],
    ["leading space", " //evil.com"],
    ["no leading slash", "evil.com"],
    ["dot-segment collapses to //", "/.//evil.com"],
    ["double dot-segment collapses to //", "/..//evil.com"],
    ["nested dot-segment collapses to //", "/a/..//evil.com"],
    ["newline injection", "/dashboard\n//evil.com"],
    ["tab injection", "/\t/evil.com"],
    ["null byte", "/dashboard\u0000"],
  ])("falls back for %s", (_label, input) => {
    expect(safeNextPath(input)).toBe("/dashboard");
  });

  it.each([
    ["empty string", ""],
    ["null", null],
    ["undefined", undefined],
    ["number", 42],
    ["array", ["/dashboard"]],
    ["object", { next: "/dashboard" }],
  ])("falls back for non-string input: %s", (_label, input) => {
    expect(safeNextPath(input)).toBe("/dashboard");
  });

  it("falls back for very long values", () => {
    expect(safeNextPath(`/${"a".repeat(3000)}`)).toBe("/dashboard");
  });
});

describe("safeNextPath: avoids redirect loops", () => {
  it.each(["/login", "/login?next=/dashboard", "/login/", "/signup", "/signup/x"])(
    "falls back for %s",
    (input) => {
      expect(safeNextPath(input)).toBe("/dashboard");
    },
  );
});

describe("safeNextPath: custom fallback", () => {
  it("uses the provided fallback", () => {
    expect(safeNextPath("//evil.com", "/home")).toBe("/home");
    expect(safeNextPath(undefined, "/home")).toBe("/home");
  });
});
