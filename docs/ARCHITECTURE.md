# AI Project Factory: Technical Architecture

**Status:** sections 0 and 7 describe what is implemented (the MVP). Sections
3 to 6 and 8 to 10 are the original longer-term design and are **not**
implemented; the MVP deliberately replaces them with the simpler four-agent flow.

## 0. Implemented MVP: four-agent generator

- **LLM provider:** one provider, one model, one server-side key per run: Google
  Gemini through its OpenAI-compatible endpoint (`GEMINI_API_KEY`,
  `GEMINI_MODEL`; free tier) or OpenAI (`OPENAI_API_KEY`, `OPENAI_MODEL`).
  `src/lib/ai/config.ts` picks the provider (`LLM_PROVIDER`, or the only key
  present) and holds per-provider settings; `chat-client.ts` is the shared
  Chat Completions client. Gemini differences: `max_tokens` (with headroom,
  because thinking tokens count against it), `reasoning_effort: low`, and no
  `response_format` (JSON comes from the prompts plus a tolerant parser). Agents
  only see the `LlmClient` interface (`src/lib/agents/llm.ts`), which is what
  the tests replace with a scripted fake.
- **Agents** (`src/lib/agents/`): `agents.ts` (one function per agent),
  `prompts.ts` (a distinct system prompt each), `schemas.ts` (validates each
  agent's output contract), `static-checks.ts` (deterministic HTML checks given
  to QA), `pipeline.ts` (sequential orchestration, one QA correction at most).
- **Flow:** idea -> Manager (JSON plan) -> Designer (JSON design + copy) ->
  Developer (index.html) -> QA (JSON review) -> optional single Developer
  correction -> result. Each stage receives the previous stage's real output.
- **Transport:** `POST /api/generate` checks the session with the auth server,
  validates input, checks the key is configured, saves name + idea to the
  existing `projects` table, then streams newline-delimited JSON events as agents
  start and finish. One run per user at a time (in memory, per server instance).
- **Failure behaviour:** a failing stage stops the run and is shown on that
  agent's card. If only the QA correction fails, the first version is kept and
  the UI says so.
- **Local demo mode:** `npm run demo` sets `DEMO_MODE=true`; `src/lib/demo.ts`
  honours it only when `NODE_ENV=development` and not on Vercel. The proxy then
  skips Supabase, `/` goes to `/demo`, and `POST /api/demo/generate` runs the same
  pipeline with no auth, database or saving. Outside demo mode `/demo` and the
  demo API return 404 and the authenticated app is unchanged.
- **Hosted demo (Vercel):** `HOSTED_DEMO_MODE=true` plus `VERCEL_ENV=production`
  enables the same demo routes publicly, still without Supabase. `POST
  /api/demo/unlock` verifies `DEMO_ACCESS_CODE` (constant-time) and sets an
  HMAC-signed, 2-hour, `__Host-` cookie (HttpOnly, Secure, SameSite=Lax) signed
  with `DEMO_SESSION_SECRET`; `POST /api/demo/generate` requires it on every
  request, plus same-origin JSON. Misconfiguration fails closed. In-memory
  counters are per instance and best effort only; the AI provider's free quota is
  the hard cost ceiling. `vercel.json` enables Fluid Compute (Hobby: 300 s max).
- **Not stored:** generated HTML stays in the browser (preview and download).
- **Generated code is untrusted:** iframe `sandbox="allow-scripts"` plus a
  restrictive CSP injected into the preview copy only.
- **Limits:** one request is bounded by `maxDuration = 300` s; a hosting plan with
  a shorter limit would cut a long run off.

## 1. Goal

Let a user describe a website idea in plain language and receive a working,
reviewable website. Five specialised AI agents split the work, and a shared
database keeps their outputs versioned and traceable.

## 2. Technology stack

| Concern | Choice | Notes |
|---|---|---|
| Web app and API | Next.js (App Router), TypeScript | Server Components, Route Handlers, Server Actions |
| Styling | Tailwind CSS | |
| Database and auth | Supabase (Postgres, Auth) | Row Level Security on every table |
| Version control | GitHub | `main` stable, `dev` active |
| Hosting | Vercel | Deployment is a separate, later step |
| LLM provider | **Open decision** | The agent runtime is written against an interface so the provider can be swapped |

## 3. The five agents

Each agent has one responsibility, reads versioned artifacts, and writes new
versioned artifacts. Agents never edit each other's artifacts; they produce a
new version or a review.

### 3.1 Manager agent (orchestrator)

- **Responsibility:** turn the user's idea into a brief and a plan, assign
  tasks, check results, decide when the project is done or needs another round.
- **Reads:** user request, all artifacts, testing reports.
- **Writes:** `brief`, `plan`, task assignments, final summary.
- **Decides:** task order, when to request revisions, when to stop (see 5.3).

### 3.2 Design agent

- **Responsibility:** page structure, visual style, component list, responsive
  behaviour, accessibility requirements.
- **Reads:** `brief`, `plan`.
- **Writes:** `design_spec` (layout tree, color and type tokens, component
  inventory).

### 3.3 Development agent

- **Responsibility:** implement the website as a Next.js and Tailwind project
  from the design spec and copy.
- **Reads:** `design_spec`, `copy_deck`, `plan`.
- **Writes:** `source_code` (a file tree plus dependency list).

### 3.4 Content agent

- **Responsibility:** headings, body text, calls to action, metadata, in the
  language and tone from the brief.
- **Reads:** `brief`, `design_spec` (for length and placement constraints).
- **Writes:** `copy_deck` (text keyed by page and section).

### 3.5 Testing agent

- **Responsibility:** verify the generated site against the brief and design.
- **Reads:** `source_code`, `design_spec`, `copy_deck`.
- **Runs:** install, lint, typecheck and build inside an isolated sandbox, plus
  accessibility and broken-link checks.
- **Writes:** `test_report` listing each finding with severity and the agent
  that should fix it.

## 4. How the agents collaborate

```
User request
     |
     v
 Manager --(brief, plan)--> artifacts store
     |
     +--> Design ----(design_spec)-----+
     |                                 v
     +--> Content --(copy_deck)--> Development --(source_code)--> Testing
                                                                    |
 Manager <-----------------(test_report)----------------------------+
     |
     +--> done, or revision tasks back to the responsible agent
```

1. The Manager writes the brief and plan from the user request.
2. Design and Content run next. Content may start from the brief alone and
   refine once the design spec exists.
3. Development starts once both a design spec and a copy deck exist.
4. Testing runs against the generated code.
5. The Manager reads the test report and either finishes or sends targeted
   revision tasks to the agent named in each finding.

Communication is **through stored artifacts and task records, not free-form
chat between agents.** This keeps every step auditable and replayable.

## 5. Orchestration

### 5.1 Task lifecycle

`queued -> running -> succeeded | failed | needs_revision`

The type contracts live in `src/lib/agents/types.ts` (`AgentTask`,
`AgentResult`, `Artifact`, `Agent`).

### 5.2 Execution model

- A user request creates a `run` for a project.
- The Manager creates tasks. A task runner picks up `queued` tasks, calls the
  responsible agent, stores the result, and notifies the Manager.
- Long-running work must not depend on a single HTTP request. **Open
  decision:** run the task runner as a background job (for example a queue or
  Supabase Edge Functions) rather than inside a Vercel request, because
  serverless request time limits are shorter than a full generation run.

### 5.3 Safeguards against runaway loops

- Maximum revision rounds per task and per run (proposed: 3 and 5).
- Per-run budget cap on model calls and tokens.
- The Manager must stop and report when a cap is hit, with the open findings.

## 6. Data model (proposed, not yet created)

| Table | Purpose |
|---|---|
| `projects` | One per user idea. Owner, name, status |
| `runs` | One generation attempt for a project |
| `tasks` | Work assigned to an agent within a run |
| `artifacts` | Versioned agent outputs (`kind`, `version`, JSON `content`) |
| `events` | Append-only log of agent activity for the UI and debugging |

Every table is owned through `projects.owner_id`. **Row Level Security** is
enabled on all of them so a user can only read and write their own rows. No
migration has been applied; the `supabase/migrations/` folder is empty on
purpose.

## 7. Security

- **Secrets:** only `.env.local` and Vercel environment variables hold keys.
  `.env.example` documents names with empty values. Only the Supabase
  publishable key may use the `NEXT_PUBLIC_` prefix.
- **Service-role key and LLM key:** server-only. Never imported by client code.
- **Generated code is untrusted.** The Testing agent must install and build it
  in an isolated sandbox with no access to the platform's secrets or database.
- **Prompt injection:** user-provided text and any fetched web content are
  treated as data, never as instructions to the Manager.
- **Auth:** Supabase Auth with session cookies handled in `@supabase/ssr`.
  Implemented in three layers, so no single check is relied on alone:
  1. `src/proxy.ts` refreshes the session and redirects signed-out visitors
     away from private pages (a quick, optimistic check using `getClaims()`).
     It never redirects signed-in visitors away from `/login` or `/signup`:
     its check is local only, so a revoked session still looks valid to it,
     and acting on that caused a redirect loop. Those two pages instead use
     the server-verified user (`SignedOutOnly`).
  2. `requireUser()` in `src/lib/auth/dal.ts` asks the Supabase auth server
     (`getUser()`) before any private page renders or server action runs.
     `getSession()` is never trusted on the server.
  3. Row Level Security on `projects`: `owner_id` is filled in by the database
     from the verified login, and policies limit every operation to the owner.
- **Redirects:** the post-login `next` path is reduced to a same-site relative
  path by `safeNextPath()`, which also rejects paths that normalise to `//host`.
- **Verification:** unit tests cover the redirect and validation helpers, and
  `supabase/tests/projects_rls.test.sql` checks the RLS rules in a transaction
  that always rolls back.

## 8. Delivery of generated websites

**Open decision.** Options for what "finished" means for a generated site:

1. Download as a zip of the project.
2. Push to a GitHub repository owned by the user.
3. Deploy to Vercel under the user's account.

Start with option 1 for the graduation demo; options 2 and 3 need extra OAuth
and permission work.

## 9. Suggested roadmap

1. Supabase project, auth flow, `projects` table with RLS.
2. Agent runtime interface and one real agent end to end (Manager).
3. Design and Content agents, artifact versioning.
4. Development agent and the sandboxed Testing agent.
5. Revision loop with caps, then the UI for following a run.
6. Vercel deployment of the platform itself.

## 10. Open decisions summary

- LLM provider and model per agent.
- Background execution mechanism for task runs.
- Delivery format of generated websites.
- Whether generated sites use Supabase themselves.
