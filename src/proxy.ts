import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { getProxyRedirect } from "@/lib/auth/proxy-rules";
import { getDemoKind, getDemoRedirect } from "@/lib/demo";

/**
 * First line of defence only: refreshes the session and redirects visitors
 * without a valid login away from private pages. The real checks live in
 * `requireUser()` (next to the data) and in the database's RLS policies.
 *
 * It deliberately never redirects signed-in visitors away from /login or
 * /signup: its token check is local only, and acting on it there can cause a
 * redirect loop for revoked sessions. See `getProxyRedirect`.
 */

/** Redirect while keeping any cookies the session refresh just set. */
function redirectWithSession(
  request: NextRequest,
  sessionResponse: NextResponse,
  destination: string,
) {
  const redirect = NextResponse.redirect(new URL(destination, request.url));
  sessionResponse.cookies
    .getAll()
    .forEach((cookie) => redirect.cookies.set(cookie));
  sessionResponse.headers.forEach((value, key) => {
    if (key.toLowerCase() === "cache-control") redirect.headers.set(key, value);
  });
  return redirect;
}

export async function proxy(request: NextRequest) {
  // Demo modes (local development, or the explicitly enabled hosted demo): no
  // Supabase, no sessions. The account app below is untouched and is what runs
  // whenever demo mode is off.
  if (getDemoKind()) {
    const { pathname } = request.nextUrl;
    if (pathname === "/api/generate") return new NextResponse(null, { status: 404 });
    const demoDestination = getDemoRedirect(pathname);
    return demoDestination
      ? NextResponse.redirect(new URL(demoDestination, request.url))
      : NextResponse.next();
  }

  // The demo page and demo API must not exist outside demo mode: answer 404
  // before anything else (no Supabase needed to say no).
  const path = request.nextUrl.pathname;
  if (path === "/demo" || path.startsWith("/demo/") || path.startsWith("/api/demo/")) {
    return new NextResponse(null, { status: 404 });
  }

  const { response, claims } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  const destination = getProxyRedirect(pathname, search, claims !== null);
  if (destination) {
    return redirectWithSession(request, response, destination);
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
