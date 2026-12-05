import { PROJECT_NAME_MAX_LENGTH } from "../auth/validation";

/** Fallback project name taken from the first line of the idea. */
export function deriveProjectName(idea: string): string {
  const firstLine = idea.trim().split(/\r?\n/)[0].replace(/\s+/g, " ");
  const max = Math.min(60, PROJECT_NAME_MAX_LENGTH);
  if (firstLine.length <= max) return firstLine || "Untitled website";
  return `${firstLine.slice(0, max - 1).trimEnd()}…`;
}
