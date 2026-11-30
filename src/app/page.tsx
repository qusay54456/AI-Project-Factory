const agents = [
  { name: "Manager", role: "Plans the work and coordinates the other agents" },
  { name: "Design", role: "Turns the brief into layout, style and components" },
  { name: "Development", role: "Writes the website code" },
  { name: "Content", role: "Writes and refines the site copy" },
  { name: "Testing", role: "Checks the result and reports problems" },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-3">
        <p className="text-sm font-medium uppercase tracking-wide text-zinc-500">
          Graduation project
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          AI Project Factory
        </h1>
        <p className="text-lg leading-8 text-zinc-600 dark:text-zinc-400">
          A platform where specialised AI agents turn an idea into a working
          website. This is the initial scaffold: the agents are not implemented
          yet.
        </p>
      </header>

      <section aria-labelledby="agents-heading" className="flex flex-col gap-4">
        <h2 id="agents-heading" className="text-xl font-semibold">
          Planned agents
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {agents.map((agent) => (
            <li
              key={agent.name}
              className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
            >
              <p className="font-medium">{agent.name}</p>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {agent.role}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
