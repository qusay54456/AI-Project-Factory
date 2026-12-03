# AI-Project-Factory

AI-powered website generation platform using multiple specialised AI agents
(Manager, Design, Development, Content, Testing). University graduation project.

**Status:** user accounts and a basic project dashboard are in place. The
agents are designed but not implemented yet. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Generate route types, then run the TypeScript compiler without emitting files |
| `npm test` | Run the unit tests (Vitest) |

## Project structure

```
src/
  proxy.ts               Refreshes the session; sends signed-out visitors away from private pages
  app/
    (auth)/              /login and /signup pages and their server actions
    auth/confirm/        Email confirmation link handler (used when confirmation is on)
    auth/check-email/    "Check your email" page
    dashboard/           Private page: list and create your own projects
  components/
    ui/                  Reusable form components
    site-header.tsx      Header with sign in / sign out
    signed-out-only.tsx  Shows /login and /signup only to signed-out visitors
  lib/
    auth/                Session checks (dal.ts), redirect safety, input validation
    projects/            Project queries
    supabase/            Browser, server and proxy Supabase clients
    agents/              Agent type contracts (implementations come later)
supabase/
  migrations/            Database migrations (already applied to the project)
  tests/                 SQL test for the Row Level Security rules
tests/unit/              Unit tests
docs/                    Architecture and design documents
```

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
npm test             # unit tests: redirect safety and input validation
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
