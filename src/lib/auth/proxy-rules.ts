/**
 * The proxy's routing rules, kept free of Next.js and Supabase so they can be
 * unit tested on their own.
 */

const PROTECTED_PREFIXES = ["/dashboard"];

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Returns the URL to redirect to, or null to let the request through.
 *
 * Only private pages ever redirect, and only when there are no token claims.
 *
 * Public pages, including /login and /signup, must NEVER redirect because of
 * claims. The proxy only checks the token locally, so a revoked session (user
 * deleted, signed out elsewhere) still looks valid here until the token
 * expires. If /login sent such a visitor to /dashboard, and /dashboard, which
 * asks the auth server, sent them straight back to /login, the browser would
 * loop forever. /login and /signup make their own server-verified check
 * instead (see SignedOutOnly), so the two pages can never disagree.
 */
export function getProxyRedirect(
  pathname: string,
  search: string,
  hasClaims: boolean,
): string | null {
  const isProtected = PROTECTED_PREFIXES.some((prefix) =>
    matchesPrefix(pathname, prefix),
  );

  if (isProtected && !hasClaims) {
    const next = new URLSearchParams({ next: `${pathname}${search}` });
    return `/login?${next}`;
  }

  return null;
}
