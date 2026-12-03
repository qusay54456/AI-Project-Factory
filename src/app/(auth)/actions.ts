"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { validateEmail, validateNewPassword } from "@/lib/auth/validation";

export type AuthFormState = {
  error?: string;
  /** Echoed back so the email field keeps its value after an error. */
  email?: string;
};

const GENERIC_LOGIN_ERROR = "Invalid email or password.";

function echoEmail(raw: FormDataEntryValue | null): string {
  return typeof raw === "string" ? raw.trim().slice(0, 254) : "";
}

export async function login(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = echoEmail(formData.get("email"));
  const parsedEmail = validateEmail(email);
  const password = formData.get("password");

  if (!parsedEmail.ok || typeof password !== "string" || password === "") {
    return { error: GENERIC_LOGIN_ERROR, email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsedEmail.value,
    password,
  });

  if (error) {
    // Specific messages only where the user can act on them. Anything else
    // stays generic so the form does not reveal which emails are registered.
    if (error.code === "email_not_confirmed") {
      return {
        error: "Please confirm your email address before signing in.",
        email,
      };
    }
    if (error.code === "over_request_rate_limit") {
      return {
        error: "Too many attempts. Please wait a few minutes and try again.",
        email,
      };
    }
    return { error: GENERIC_LOGIN_ERROR, email };
  }

  // `redirect` works by throwing, so it must stay outside any try/catch.
  redirect(safeNextPath(formData.get("next")));
}

export async function signup(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = echoEmail(formData.get("email"));

  const parsedEmail = validateEmail(email);
  if (!parsedEmail.ok) return { error: parsedEmail.error, email };

  const parsedPassword = validateNewPassword(formData.get("password"));
  if (!parsedPassword.ok) return { error: parsedPassword.error, email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsedEmail.value,
    password: parsedPassword.value,
  });

  if (error) {
    if (error.code === "weak_password") {
      return {
        error: "That password is too weak. Choose a longer or less common one.",
        email,
      };
    }
    if (error.code === "over_request_rate_limit") {
      return {
        error: "Too many attempts. Please wait a few minutes and try again.",
        email,
      };
    }
    return {
      error:
        "Could not create the account. If you already have one, try signing in.",
      email,
    };
  }

  // With email confirmation off, Supabase returns a session and the user is
  // already signed in. With it on, there is no session until the emailed link
  // is opened (handled by /auth/confirm).
  if (data.session) redirect("/dashboard");
  redirect("/auth/check-email");
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  // "local" ends this browser's session only, not the user's other devices.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
