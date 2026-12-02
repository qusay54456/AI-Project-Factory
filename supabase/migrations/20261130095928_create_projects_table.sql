-- Migration: create the projects table with Row Level Security.
-- Each project belongs to exactly one user (auth.users) and is only
-- visible to and editable by that user.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid()
              references auth.users (id) on delete cascade,
  name        text not null,
  description text,
  status      text not null default 'draft',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint projects_name_length
    check (char_length(btrim(name)) between 1 and 120),
  constraint projects_description_length
    check (description is null or char_length(description) <= 2000),
  constraint projects_status_valid
    check (status in ('draft', 'in_progress', 'completed', 'failed', 'archived'))
);

comment on table public.projects is
  'One row per website idea. Owned by a single user; protected by RLS.';

-- ---------------------------------------------------------------------------
-- Index: list a user's projects, newest first. Also serves owner_id lookups
-- and speeds up the RLS owner check.
-- ---------------------------------------------------------------------------
create index projects_owner_id_created_at_idx
  on public.projects (owner_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Keep updated_at accurate on every update
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_set_updated_at
  before update on public.projects
  for each row
  execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Privileges: signed-in users only. Anonymous visitors get nothing.
-- ---------------------------------------------------------------------------
revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: users can only touch their own rows
-- ---------------------------------------------------------------------------
alter table public.projects enable row level security;

create policy "Users can view their own projects"
  on public.projects
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Users can create their own projects"
  on public.projects
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Users can update their own projects"
  on public.projects
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Users can delete their own projects"
  on public.projects
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));
