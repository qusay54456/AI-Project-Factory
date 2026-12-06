// Starts the app in local demo mode: no Supabase, no sign-in, nothing saved.
// Works the same on Windows, macOS and Linux (no shell-specific env syntax).
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const keyInEnvFile =
  existsSync(".env.local") &&
  /^OPENAI_API_KEY=[ \t]*\S/m.test(readFileSync(".env.local", "utf8"));
if (!process.env.OPENAI_API_KEY && !keyInEnvFile) {
  console.log(
    "\n  Note: OPENAI_API_KEY is not set. Create a file named .env.local in this folder\n" +
      "  containing one line:  OPENAI_API_KEY=your-key  (then restart this command).\n" +
      "  The page will still open and will show a configuration message.\n",
  );
}

console.log("  Starting AI Project Factory in LOCAL DEMO MODE (no login, nothing saved).");
console.log("  Open the address printed below (usually http://localhost:3000).\n");

const child = spawn(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "dev", ...process.argv.slice(2)],
  { stdio: "inherit", env: { ...process.env, DEMO_MODE: "true" } },
);
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
