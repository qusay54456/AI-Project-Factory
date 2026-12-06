import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { isDemoMode } from "@/lib/demo";
import { Generator } from "@/app/dashboard/generator";

export const metadata: Metadata = { title: "Demo | AI Project Factory" };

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
  // Decided per request, never baked in at build time. Outside local demo
  // mode this page does not exist.
  await connection();
  if (!isDemoMode()) notFound();

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Generate a website with four AI agents
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Local demo mode: no sign-in and nothing is saved. Download the result
          before you close the page.
        </p>
      </header>
      <Generator mode="demo" />
    </>
  );
}
