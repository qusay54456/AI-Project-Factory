# AI-Project-Factory

AI-powered website generation platform using four specialised AI agents
(Project Manager, UI/UX & Content Designer, Frontend Developer, QA Testing).
University graduation project.

**Status (MVP):** sign in, then describe a website on the dashboard. The four
agents run one after another (four real, separate Gemini or OpenAI calls, plus at most one
QA-requested correction) and the finished `index.html` appears in a live preview
and can be downloaded. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Stack

- Next.js (App Router) with TypeScript
- Tailwind CSS
- Supabase (Postgres database and authentication)
- GitHub for version control
- Vercel for deployment

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in your own values
npm run dev
```

Open http://localhost:3000.

Never commit `.env.local` or any real key. Only `.env.example` is tracked.

### AI provider (Gemini free tier, or OpenAI)

The generator needs one server-side key in `.env.local`. Both providers are
called through the OpenAI-style Chat Completions format.

**Gemini (free tier, recommended for the demo):**

1. Sign in at https://aistudio.google.com/apikey with a Google account you are
   allowed to use for this, and create an API key. Do **not** enable billing or
   add a payment card; the free-tier models do not need it.
2. Put it in `.env.local`:
   ```
   GEMINI_API_KEY=your-key-here
   GEMINI_MODEL=              # optional, defaults to gemini-3.5-flash-lite
   ```
3. Restart `npm run dev` / `npm run demo`.

Good to know about the free tier:
- **Daily quota.** Free limits are per Google project, are low, and are not
  guaranteed; check yours at https://aistudio.google.com/rate-limit. One website
  uses 4 requests (5 when QA asks for a correction). Third-party readings (not
  Google's table) put the Flash models at about 20 requests/day, which is only
  about 4 websites, and the Flash-Lite models at about 500/day. That is why the
  default is `gemini-3.5-flash-lite`. If you hit the limit the app says so; it
  resets at midnight Pacific time.
- **Privacy.** On the free tier Google may use what you send to improve its
  products. Do not type private or confidential information into the demo.
- **Models.** The free-tier model IDs above come from Google's pricing page at
  the time of writing and can change. Older IDs such as `gemini-2.5-flash` are
  being retired, so keep `GEMINI_MODEL` on a current free model.

**OpenAI (paid, optional):** set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`,
default `gpt-4.1-mini`). The account must be managed by an authorized guardian,
instructor or institution.

Provider choice: if only one key is set, that provider is used. If both are set,
set `LLM_PROVIDER=gemini` or `LLM_PROVIDER=openai`; the app refuses to guess so a
paid account is never used by accident.

The key is only read on the server (`src/lib/ai/`), is never sent to the browser
and never logged. Without a key the dashboard shows a configuration message and
nothing is generated or faked. Neither default model was tested against a live
account while building (the build sandbox cannot reach Google or OpenAI), so do
one real run before presenting.

## Local demo mode (simplest way to run it, no Supabase)

For a demonstration you only need Node.js and a free Gemini API key (see above). No Supabase, no
sign-up, no database, nothing is saved.

On Windows:

1. Install **Node.js 22 LTS** from https://nodejs.org (accept the defaults).
2. Get the project: with Git, `git clone https://github.com/qusay54456/AI-Project-Factory.git`
   then `cd AI-Project-Factory` and `git checkout dev`; or download the `dev`
   branch as a ZIP from GitHub and extract it.
3. In that folder, create a file named `.env.local` (Notepad is fine; make sure
   it is not saved as `.env.local.txt`) with one line:
   ```
   GEMINI_API_KEY=your-key-here
   ```
   (Get the free key as described above, without enabling billing.)
4. In a terminal in that folder run:
   ```
   npm install
   npm run demo
   ```
5. Open the address it prints (usually http://localhost:3000). It goes straight
   to the generator.

`npm run demo` sets `DEMO_MODE=true` for you. Demo mode only works in local
development: it is ignored for production builds (`npm run build` / `npm start`)
and on Vercel, where `/demo` and `/api/demo/generate` return 404 and the normal
authenticated app (sign-in, Row Level Security) runs unchanged. The four agents
are the same real, separate LLM calls as in the full app. The result lives in
the browser only, so download `index.html` before closing the page.

## Website generator

1. **Project Manager** turns the idea into a JSON plan (audience, purpose, pages,
   sections, features).
2. **UI/UX & Content Designer** receives the plan and writes the visual style,
   colors, layout and the website copy.
3. **Frontend Developer** receives plan and design and writes one standalone
   `index.html` (HTML, CSS and JavaScript, no external resources).
4. **QA Testing Agent** reviews the page against the idea, plan and design (plus
   automatic code checks). If needed it asks the developer for **one** correction.

Each stage is a separate model call with its own system prompt, and the dashboard
shows each agent's real status as events arrive. The preview is a sandboxed
iframe (`allow-scripts` only, plus a CSP that blocks all network access).
The generated HTML is not stored: it lives in the browser until you download it.
The project name and original idea are saved in the existing `projects` table
(no schema change). Generation takes roughly 1 to 3 minutes. Each run spends API
credit, and a user can only run one generation at a time.

## Authentication and project ownership

- Sign up at `/signup`, sign in at `/login`, sign out from the header.
- `/dashboard` is private. It lists only your own projects and lets you create
  new ones. There is no edit or delete screen yet.
- A project's owner is never sent by the browser. The database fills in
  `owner_id` from the verified login (`default auth.uid()`), and Row Level
  Security rejects any other value.
- Private pages are protected in three layers: `src/proxy.ts` (quick redirect),
  `requireUser()` in `src/lib/auth/dal.ts` (asks the Supabase auth server on
  every private page and server action), and the database's RLS policies.
- `/login` and `/signup` send you to the dashboard only after the auth server
  confirms your session (`SignedOutOnly`). The proxy never redirects away from
  them, so a revoked or invalid session cannot cause a redirect loop.

## Supabase dashboard settings (set manually)

These cannot be changed from code. In the Supabase dashboard for the project:

1. **Authentication, Sign In / Providers, Email:** turn **Confirm email** off
   while developing, so a new account can sign in immediately. Keep the email
   provider itself enabled. (Menu labels can differ slightly between dashboard
   versions.)
2. **Authentication, URL Configuration:**
   - Site URL: `http://localhost:3000` while developing.
   - Redirect URLs: add `http://localhost:3000/**`, and later your Vercel URL.

### Turning email confirmation on later

The code already supports it. Before enabling **Confirm email**:

1. Set up a custom SMTP provider (Authentication, Emails, SMTP Settings).
   Supabase's built-in sender is limited and may only deliver to your own team's
   addresses.
2. In Authentication, Email Templates, edit **Confirm sign up** and change the
   link to:
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
3. Set the Site URL to your real domain.

## Testing

```bash
npm test             # unit tests (LLM is mocked: no API quota or credit is used)
npm run lint
npm run typecheck
npm run build
```

**Database security test.** `supabase/tests/projects_rls.test.sql` checks that
users cannot read or change each other's projects. Paste it into the Supabase
SQL editor and run it. It creates two throwaway users inside a transaction and
always ends with an intentional error that rolls everything back, so no data is
left behind. Read the `RLS TEST REPORT` in the error message: every line should
say `PASS`.

### Manual check of sign up, sign in, sign out and projects

1. Run `npm run dev` and open http://localhost:3000/dashboard while signed out.
   You should land on `/login?next=%2Fdashboard`.
2. Open `/signup`, create an account (email plus a password of 8+ characters).
   With confirmation off you land on `/dashboard`.
3. Create a project. It appears under "Existing projects".
4. Click **Sign out** in the header. You return to `/login`, and `/dashboard`
   redirects to `/login` again.
5. Sign up a second account in a private window. Its dashboard must be empty and
   must not show the first account's project. Create one, then check the first
   account still sees only its own.
6. Visit `/login` while signed in: you should be sent to `/dashboard`.

## Branching

- `main`: stable branch.
- `dev`: active development. Open pull requests from `dev` into `main`.
