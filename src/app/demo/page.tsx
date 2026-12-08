import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDemoKind } from "@/lib/demo";
import {
  DEMO_COOKIE_NAME,
  getHostedDemoConfig,
  verifySessionToken,
} from "@/lib/demo-access";
import { Generator } from "@/app/dashboard/generator";
import { AccessForm } from "./access-form";

export const metadata: Metadata = {
  title: "Demo | AI Project Factory",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <DemoContent />
      </Suspense>
    </main>
  );
}

async function DemoContent() {
  // Decided per request, never baked in at build time. Outside demo modes
  // this page does not exist.
  await connection();
  const kind = getDemoKind();
  if (!kind) notFound();

  if (kind === "hosted") {
    const config = getHostedDemoConfig();
    if (!config.ok) {
      return (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          {config.message}
        </p>
      );
    }
    const token = (await cookies()).get(DEMO_COOKIE_NAME)?.value;
    if (!verifySessionToken(token, config.sessionSecret)) return <AccessForm />;
  }

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Generate a website with four AI agents
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {kind === "hosted"
            ? "Public demo: nothing is saved. Download the result before you close the page."
            : "Local demo mode: no sign-in and nothing is saved. Download the result before you close the page."}
        </p>
      </header>
      <Generator mode="demo" />
    </>
  );
}
