const DEFAULT_PATH = "/dashboard";

/** Pages that must never be used as a post-login target (avoids loops). */
const BLOCKED_PREFIXES = ["/login", "/signup"];

/**
 * Turns a user-supplied "next" value into a safe, same-origin path.
 *
 * Only plain relative paths such as "/dashboard?tab=1" are accepted. Anything
 * that could send the user to another site (absolute URLs, "//host",
 * backslash tricks, control characters) falls back to the default path.
 */
export function safeNextPath(
  value: unknown,
  fallback: string = DEFAULT_PATH,
): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
    return fallback;
  }

  // Must start with exactly one slash, and contain no backslashes or
  // control characters (browsers treat "\" like "/").
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;

  let parsed: URL;
  try {
    parsed = new URL(value, "http://placeholder.invalid");
  } catch {
    return fallback;
  }

  // Resolving against a dummy origin must keep us on that origin.
  if (parsed.origin !== "http://placeholder.invalid") return fallback;

  const { pathname } = parsed;
  if (
    BLOCKED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  ) {
    return fallback;
  }

  const result = `${pathname}${parsed.search}${parsed.hash}`;

  // Dot-segments are normalised away by URL parsing, so "/.//evil.com" becomes
  // "//evil.com", which browsers read as a link to another site. Check the
  // normalised result, not just the raw input.
  if (result.startsWith("//")) return fallback;

  return result;
}
