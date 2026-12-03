import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignedOutOnly } from "@/components/signed-out-only";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in | AI Project Factory" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      {/* Reading searchParams is request-time data, so it streams in here. */}
      <Suspense fallback={<div className="h-48" aria-hidden />}>
        <LoginFormLoader searchParams={props.searchParams} />
      </Suspense>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        No account yet?{" "}
        <Link href="/signup" className="font-medium underline">
          Create one
        </Link>
      </p>
    </>
  );
}

async function LoginFormLoader({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const confirmationFailed = params.error === "confirmation_failed";
  const next = safeNextPath(rawNext);

  // Already signed in (verified by the auth server)? Go where they were headed.
  return (
    <SignedOutOnly redirectTo={next}>
      <LoginForm
        next={next}
        notice={
          confirmationFailed
            ? "That confirmation link is invalid or has expired. Try signing in, or sign up again."
            : undefined
        }
      />
    </SignedOutOnly>
  );
}
