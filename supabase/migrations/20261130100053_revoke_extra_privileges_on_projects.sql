-- Migration: tighten privileges on public.projects.
-- Supabase's default privileges gave the authenticated role TRUNCATE,
-- REFERENCES and TRIGGER on new tables. TRUNCATE bypasses Row Level Security,
-- and none of the three are needed by the app. Keep only the four
-- privileges that the RLS policies are designed around.

revoke truncate, references, trigger on public.projects from authenticated;
