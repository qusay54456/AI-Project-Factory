import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/dal";

type SignedOutOnlyProps = {
  children: React.ReactNode;
  /** Where to send a visitor who is already signed in. */
  redirectTo?: string;
};

/**
 * Shows its children only to visitors who are NOT signed in.
 *
 * It uses the server-verified user (`getUser()`), the same check the private
 * pages use, so the two can never disagree about whether a session is valid.
 * A revoked or invalid session counts as signed out here: the form is shown
 * instead of bouncing the visitor between /login and /dashboard.
 *
 * Reads cookies, so render it inside <Suspense> (Cache Components).
 */
export async function SignedOutOnly({
  children,
  redirectTo = "/dashboard",
}: SignedOutOnlyProps) {
  const user = await getCurrentUser();
  if (user) redirect(redirectTo);
  return <>{children}</>;
}
