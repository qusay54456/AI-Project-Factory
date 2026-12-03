"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/dal";
import { validateProjectInput } from "@/lib/auth/validation";

export type CreateProjectState = {
  error?: string;
  message?: string;
  /** Echoed back so the form keeps what the user typed after an error. */
  values?: { name: string; description: string };
};

export async function createProject(
  _previous: CreateProjectState,
  formData: FormData,
): Promise<CreateProjectState> {
  // Server actions are public endpoints: always verify the session here.
  await requireUser();

  const rawName = formData.get("name");
  const rawDescription = formData.get("description");
  const values = {
    name: typeof rawName === "string" ? rawName : "",
    description: typeof rawDescription === "string" ? rawDescription : "",
  };

  const parsed = validateProjectInput(rawName, rawDescription);
  if (!parsed.ok) return { error: parsed.error, values };

  const supabase = await createClient();

  // `owner_id` is deliberately not sent. The database fills it in from the
  // verified login token (default auth.uid()), and RLS rejects any other
  // value, so the client can never choose who owns a project.
  const { error } = await supabase.from("projects").insert({
    name: parsed.value.name,
    description: parsed.value.description,
  });

  if (error) {
    return {
      error: "Could not create the project. Please try again.",
      values,
    };
  }

  revalidatePath("/dashboard");
  return { message: "Project created." };
}
