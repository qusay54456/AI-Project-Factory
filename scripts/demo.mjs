// Starts the app in local demo mode: no Supabase, no sign-in, nothing saved.
// Works the same on Windows, macOS and Linux (no shell-specific env syntax).
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const envFile = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
const hasKey = (name) =>
  Boolean(process.env[name]) || new RegExp(`^${name}=[ \\t]*\\S`, "m").test(envFile);
if (!hasKey("GEMINI_API_KEY") && !hasKey("OPENAI_API_KEY")) {
  console.log(
    "\n  Note: no AI key is set. Create a file named .env.local in this folder\n" +
      "  containing one line:  GEMINI_API_KEY=your-key  (then restart this command).\n" +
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
