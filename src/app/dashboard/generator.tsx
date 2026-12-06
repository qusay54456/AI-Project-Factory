"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createNdjsonParser } from "@/lib/agents/ndjson";
import { buildPreviewDocument } from "@/lib/agents/preview";
import {
  AGENT_INFO,
  AGENT_ORDER,
  type AgentId,
  type AgentStatus,
  type PipelineEvent,
} from "@/lib/agents/types";
import {
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
} from "@/lib/auth/validation";

type AgentView = {
  status: AgentStatus;
  summary?: string;
  detail?: unknown;
  durationMs?: number;
};

const freshAgents = (): Record<AgentId, AgentView> => ({
  manager: { status: "pending" },
  designer: { status: "pending" },
  developer: { status: "pending" },
  qa: { status: "pending" },
});

const STATUS_STYLE: Record<AgentStatus, string> = {
  pending: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
  running: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  done: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  error: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};
const STATUS_LABEL: Record<AgentStatus, string> = {
  pending: "Waiting",
  running: "Running…",
  done: "Done",
  error: "Failed",
};

export function Generator({ mode = "account" }: { mode?: "account" | "demo" }) {
  const demo = mode === "demo";
  const router = useRouter();
  const [idea, setIdea] = useState("");
  const [name, setName] = useState("");
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);
  const [agents, setAgents] = useState(freshAgents);
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const previewDoc = useMemo(() => (html ? buildPreviewDocument(html) : null), [html]);

  function handleEvent(event: PipelineEvent) {
    if (event.type === "project") setSavedName(event.name);
    else if (event.type === "agent") {
      setAgents((prev) => ({
        ...prev,
        [event.agent]: {
          status: event.status,
          summary: event.summary,
          detail: event.detail ?? prev[event.agent].detail,
          durationMs: event.durationMs,
        },
      }));
    } else if (event.type === "complete") setHtml(event.html);
    else if (event.type === "error") setError(event.message);
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    if (running) return;
    setRunning(true);
    setStarted(false);
    setError(null);
    setNotConfigured(false);
    setHtml(null);
    setSavedName(null);
    setAgents(freshAgents());
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(demo ? "/api/demo/generate" : "/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea, name }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
          message?: string;
        } | null;
        setNotConfigured(data?.error === "not_configured");
        setError(data?.message ?? "Something went wrong. Please try again.");
        return;
      }
      setStarted(true);
      const parser = createNdjsonParser(handleEvent);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.feed(decoder.decode(value, { stream: true }));
      }
      parser.flush();
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError("The connection was lost before the generation finished.");
      } else {
        setError("Generation cancelled.");
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
      if (!demo) router.refresh(); // show the saved project in the list below
    }
  }

  function download() {
    if (!html) return;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "index.html";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={generate} className="flex flex-col gap-4">
        {demo ? null : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="gen-name" className="text-sm font-medium">
            Project name <span className="text-zinc-500">(optional)</span>
          </label>
          <input
            id="gen-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={PROJECT_NAME_MAX_LENGTH}
            disabled={running}
            className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-300 dark:border-zinc-700 dark:focus:ring-zinc-700"
          />
        </div>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="gen-idea" className="text-sm font-medium">
            Describe your website idea
          </label>
          <textarea
            id="gen-idea"
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            rows={4}
            required
            minLength={10}
            maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
            disabled={running}
            placeholder="e.g. A landing page for a small neighbourhood bakery with opening hours, a menu and a contact form."
            className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-300 dark:border-zinc-700 dark:focus:ring-zinc-700"
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={running || idea.trim().length < 10}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {running ? "Generating…" : "Generate Website"}
          </button>
          {running ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
            >
              Cancel
            </button>
          ) : null}
          <p className="text-xs text-zinc-500">Usually takes 1–3 minutes.</p>
        </div>
      </form>

      {error ? (
        <div
          role="alert"
          className={`rounded-md border p-3 text-sm ${
            notConfigured
              ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
              : "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
          }`}
        >
          {error}
        </div>
      ) : null}

      {started || agents.manager.status !== "pending" ? (
        <section aria-labelledby="agents-heading" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id="agents-heading" className="font-semibold">
              Agents
            </h3>
            {savedName ? (
              <p className="text-xs text-zinc-500">Saved as project “{savedName}”</p>
            ) : null}
          </div>
          <ol className="grid gap-3 sm:grid-cols-2">
            {AGENT_ORDER.map((id, index) => {
              const view = agents[id];
              return (
                <li
                  key={id}
                  className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">
                        {index + 1}. {AGENT_INFO[id].label}
                      </p>
                      <p className="text-xs text-zinc-500">{AGENT_INFO[id].role}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[view.status]}`}
                    >
                      {STATUS_LABEL[view.status]}
                    </span>
                  </div>
                  {view.summary ? (
                    <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
                      {view.summary}
                    </p>
                  ) : null}
                  {view.durationMs !== undefined ? (
                    <p className="mt-1 text-xs text-zinc-500">
                      {(view.durationMs / 1000).toFixed(1)} s
                    </p>
                  ) : null}
                  {view.detail !== undefined ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-zinc-600 dark:text-zinc-400">
                        View agent output
                      </summary>
                      <pre className="mt-2 max-h-64 overflow-auto rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-900">
                        {JSON.stringify(view.detail, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {previewDoc ? (
        <section aria-labelledby="preview-heading" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 id="preview-heading" className="font-semibold">
              Live preview
            </h3>
            <button
              type="button"
              onClick={download}
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Download index.html
            </button>
          </div>
          {/* Untrusted generated code: scripts allowed, but no same-origin access,
              no forms, no popups, no top navigation. */}
          <iframe
            title="Generated website preview"
            sandbox="allow-scripts"
            srcDoc={previewDoc}
            className="h-[640px] w-full rounded-md border border-zinc-200 bg-white dark:border-zinc-800"
          />
        </section>
      ) : null}
    </div>
  );
}
