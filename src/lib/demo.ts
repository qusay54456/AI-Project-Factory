/**
 * Local demo mode: the AI generator without Supabase, sign-in or saving.
 *
 * It is deliberately hard to turn on by accident. All three must hold:
 *  - DEMO_MODE=true (set for you by `npm run demo`)
 *  - NODE_ENV=development (so a production build can never be in demo mode)
 *  - not running on Vercel
 * Otherwise the normal authenticated app runs, unchanged.
 */
export function isDemoMode(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    env.DEMO_MODE === "true" &&
    env.NODE_ENV === "development" &&
    !env.VERCEL
  );
}

const DEMO_HOME = "/demo";
const ACCOUNT_PREFIXES = ["/dashboard", "/login", "/signup", "/auth"];

/** In demo mode the account pages do not exist; send visitors to the generator. */
export function getDemoRedirect(pathname: string): string | null {
  if (pathname === "/") return DEMO_HOME;
  const hit = ACCOUNT_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  return hit ? DEMO_HOME : null;
}

/**
 * Hosted demo mode: the same generator on a public URL (Vercel), still with no
 * Supabase and no accounts, but behind a shared access code.
 *
 * It must be switched on explicitly (HOSTED_DEMO_MODE=true) and only works in
 * Vercel's Production environment (VERCEL_ENV=production), so preview
 * deployments and local production builds never expose it. Local demo mode
 * above is unchanged.
 */
export function isHostedDemoMode(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.HOSTED_DEMO_MODE === "true" && env.VERCEL_ENV === "production";
}

export type DemoKind = "local" | "hosted";

export function getDemoKind(
  env: Record<string, string | undefined> = process.env,
): DemoKind | null {
  if (isDemoMode(env)) return "local";
  if (isHostedDemoMode(env)) return "hosted";
  return null;
}
