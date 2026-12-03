import "server-only";
import { createClient } from "@/lib/supabase/server";

/** What the UI is allowed to know about a project. */
export type ProjectSummary = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  createdAt: string;
};

/**
 * Lists the given user's projects, newest first.
 *
 * The explicit `owner_id` filter is a second layer on top of RLS: even if the
 * policies were ever misconfigured, this query still only asks for the
 * caller's own rows. RLS remains the layer that actually enforces it.
 */
export async function listMyProjects(userId: string): Promise<ProjectSummary[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, status, created_at")
    .eq("owner_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error("Could not load your projects.");
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
  }));
}
