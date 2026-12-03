/**
 * Input validation shared by the auth and project forms. These checks give
 * users quick feedback; the database constraints remain the final authority.
 */

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt, which Supabase uses for passwords, ignores bytes past 72. */
export const PASSWORD_MAX_LENGTH = 72;
export const PROJECT_NAME_MAX_LENGTH = 120;
export const PROJECT_DESCRIPTION_MAX_LENGTH = 2000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(input: unknown): ValidationResult<string> {
  if (typeof input !== "string") {
    return { ok: false, error: "Enter a valid email address." };
  }
  const email = input.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  return { ok: true, value: email };
}

export function validateNewPassword(input: unknown): ValidationResult<string> {
  if (typeof input !== "string") {
    return { ok: false, error: "Enter a password." };
  }
  if (input.length < PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    };
  }
  if (new TextEncoder().encode(input).length > PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      error: `Password must be at most ${PASSWORD_MAX_LENGTH} bytes long.`,
    };
  }
  return { ok: true, value: input };
}

export type ProjectInput = { name: string; description: string | null };

export function validateProjectInput(
  nameInput: unknown,
  descriptionInput: unknown,
): ValidationResult<ProjectInput> {
  if (typeof nameInput !== "string") {
    return { ok: false, error: "Enter a project name." };
  }
  const name = nameInput.trim();
  if (name.length === 0) {
    return { ok: false, error: "Enter a project name." };
  }
  if (name.length > PROJECT_NAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `Project name must be at most ${PROJECT_NAME_MAX_LENGTH} characters.`,
    };
  }

  let description: string | null = null;
  if (descriptionInput !== null && descriptionInput !== undefined) {
    if (typeof descriptionInput !== "string") {
      return { ok: false, error: "Description must be text." };
    }
    const trimmed = descriptionInput.trim();
    if (trimmed.length > PROJECT_DESCRIPTION_MAX_LENGTH) {
      return {
        ok: false,
        error: `Description must be at most ${PROJECT_DESCRIPTION_MAX_LENGTH} characters.`,
      };
    }
    description = trimmed.length > 0 ? trimmed : null;
  }

  return { ok: true, value: { name, description } };
}
