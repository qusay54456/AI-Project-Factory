"use client";

import { useActionState } from "react";
import { login, type AuthFormState } from "../actions";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";

const initialState: AuthFormState = {};

type LoginFormProps = {
  /** Already sanitised by safeNextPath on the server. */
  next: string;
  /** Message to show before any submit, e.g. a failed confirmation link. */
  notice?: string;
};

export function LoginForm({ next, notice }: LoginFormProps) {
  const [state, formAction] = useActionState(login, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <FormMessage error={state.error ?? notice} />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
    </form>
  );
}
