import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Check your email | AI Project Factory" };

export default function CheckEmailPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
      <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        If the address can be used for a new account, we have sent a
        confirmation link to it. Open the link to finish signing up, then sign
        in.
      </p>
      <Link href="/login" className="text-sm font-medium underline">
        Back to sign in
      </Link>
    </main>
  );
}
