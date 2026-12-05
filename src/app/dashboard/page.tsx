import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/dal";
import { listMyProjects } from "@/lib/projects/queries";
import { CreateProjectForm } from "./create-project-form";
import { Generator } from "./generator";

export const metadata: Metadata = { title: "Dashboard | AI Project Factory" };

export default function DashboardPage() {
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Your projects</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Only you can see the projects you create here.
        </p>
      </header>

      {/* The session check reads cookies, so it streams in behind a boundary. */}
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <DashboardContent />
      </Suspense>
    </>
  );
}

async function DashboardContent() {
  // Verified with the auth server on every render; redirects to /login if not
  // signed in, even if the proxy check were ever bypassed.
  const user = await requireUser();
  const projects = await listMyProjects(user.id);

  return (
    <>
      <section aria-labelledby="generator-heading" className="flex flex-col gap-4">
        <h2 id="generator-heading" className="text-lg font-semibold">
          Generate a website
        </h2>
        <Generator />
      </section>

      <section aria-labelledby="new-project-heading" className="flex flex-col gap-4">
        <details>
          <summary
            id="new-project-heading"
            className="cursor-pointer text-sm font-medium text-zinc-700 dark:text-zinc-300"
          >
            Or create an empty project manually
          </summary>
          <div className="mt-4">
            <CreateProjectForm />
          </div>
        </details>
      </section>

      <section aria-labelledby="project-list-heading" className="flex flex-col gap-4">
        <h2 id="project-list-heading" className="text-lg font-semibold">
          Existing projects
        </h2>
        {projects.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            You have no projects yet. Create your first one above.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {projects.map((project) => (
              <li
                key={project.id}
                className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">{project.name}</p>
                  <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    {project.status.replace("_", " ")}
                  </span>
                </div>
                {project.description ? (
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    {project.description}
                  </p>
                ) : null}
                <p className="mt-2 text-xs text-zinc-500">
                  Created{" "}
                  {new Date(project.createdAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
