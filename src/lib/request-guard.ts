export type GuardResult =
  | { ok: true }
  | { ok: false; status: number; error: string; message: string };

/**
 * Basic request hygiene for JSON POST endpoints: same-origin and JSON only.
 * With `requireOrigin`, a request without an Origin header is refused too
 * (browsers always send it on cross-site and same-site POSTs).
 */
export function checkJsonPost(
  headers: Headers,
  options: { requireOrigin?: boolean } = {},
): GuardResult {
  const origin = headers.get("origin");
  if (origin) {
    let host = "";
    try {
      host = new URL(origin).host;
    } catch {
      /* falls through to refusal */
    }
    if (!host || host !== headers.get("host")) {
      return { ok: false, status: 403, error: "forbidden", message: "Cross-site requests are not allowed." };
    }
  } else if (options.requireOrigin) {
    return { ok: false, status: 403, error: "forbidden", message: "Cross-site requests are not allowed." };
  }
  if (!headers.get("content-type")?.includes("application/json")) {
    return { ok: false, status: 415, error: "bad_request", message: "Send JSON." };
  }
  return { ok: true };
}
