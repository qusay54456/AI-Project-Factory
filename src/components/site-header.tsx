import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/dal";
import { logout } from "@/app/(auth)/actions";
import { getDemoKind } from "@/lib/demo";

export function SiteHeader() {
  return (
    <header className="border-b border-zinc-200 dark:border-zinc-800">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-3">
        <Link href="/" className="font-semibold tracking-tight">
          AI Project Factory
        </Link>
        {/* Reads the session cookie, so it streams in behind a boundary. */}
        <Suspense fallback={<div className="h-8" aria-hidden />}>
          <HeaderActions />
        </Suspense>
      </div>
    </header>
  );
}

async function HeaderActions() {
  // Decided per request, never at build time: the build must not need Supabase
  // settings (hosted demo) and the demo kind must reflect the live environment.
  await connection();

  const demoKind = getDemoKind();
  if (demoKind) {
    return (
      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        {demoKind === "hosted" ? "Public demo" : "Local demo mode"}
      </span>
    );
  }

  const user = await getCurrentUser();

  if (!user) {
    return (
      <nav className="flex items-center gap-3 text-sm">
        <Link href="/login" className="hover:underline">
          Sign in
        </Link>
        <Link
          href="/signup"
          className="rounded-md bg-foreground px-3 py-1.5 font-medium text-background hover:opacity-90"
        >
          Sign up
        </Link>
      </nav>
    );
  }

  return (
    <nav className="flex items-center gap-3 text-sm">
      <Link href="/dashboard" className="hover:underline">
        Dashboard
      </Link>
      {user.email ? (
        <span className="hidden text-zinc-500 sm:inline">{user.email}</span>
      ) : null}
      <form action={logout}>
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-3 py-1.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Sign out
        </button>
      </form>
    </nav>
  );
}
