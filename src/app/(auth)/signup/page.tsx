import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignedOutOnly } from "@/components/signed-out-only";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Sign up | AI Project Factory" };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Create an account</h1>
      {/* The signed-in check reads cookies, so it streams in behind a boundary. */}
      <Suspense fallback={<div className="h-64" aria-hidden />}>
        <SignedOutOnly>
          <SignupForm />
        </SignedOutOnly>
      </Suspense>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Already registered?{" "}
        <Link href="/login" className="font-medium underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
