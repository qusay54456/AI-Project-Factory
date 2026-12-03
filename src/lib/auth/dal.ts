import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** The only user data the rest of the app gets to see. */
export type CurrentUser = {
  id: string;
  email: string | null;
};

/**
 * Returns the signed-in user, or null. This asks the Supabase auth server
 * (`getUser()`), so a session that was signed out elsewhere is rejected.
 * Never use `getSession()` for this on the server: it trusts the cookie.
 *
 * Reads cookies, so callers must render inside <Suspense> (Cache Components).
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
});

/** Use at the top of every private page and server action. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
