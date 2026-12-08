import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabasePublicEnv } from "./env";

/**
 * Supabase client for Server Components, Route Handlers and Server Actions.
 * Uses the publishable key plus the user's session cookies, so Row Level
 * Security applies to every query.
 */
export async function createClient() {
  // Cookies first: this marks the render as request-time, so a build without
  // Supabase settings (e.g. the hosted demo) never reaches the check below.
  // At request time a missing setting still fails loudly, exactly as before.
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabasePublicEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Safe to ignore once session refresh is handled elsewhere.
        }
      },
    },
  });
}
