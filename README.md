# AI-Project-Factory

AI-powered website generation platform using multiple specialised AI agents
(Manager, Design, Development, Content, Testing). University graduation project.

**Status:** initial scaffold. The agents are designed but not implemented yet.
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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

## Project structure

```
src/
  app/                 Routes, layouts and pages (Next.js App Router)
  components/ui/       Reusable UI components
  lib/
    supabase/          Browser and server Supabase clients
    agents/            Agent type contracts (implementations come later)
supabase/migrations/   Database migrations (none applied yet)
docs/                  Architecture and design documents
```

## Branching

- `main`: stable branch.
- `dev`: active development. Open pull requests from `dev` into `main`.
