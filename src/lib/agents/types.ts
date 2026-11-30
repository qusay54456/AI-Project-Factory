/**
 * Contracts shared by the five specialised agents.
 * These are type definitions only. No agent is implemented yet.
 * See docs/ARCHITECTURE.md for how the agents collaborate.
 */

export type AgentRole = "manager" | "design" | "development" | "content" | "testing";

export type TaskStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "needs_revision";

export type ArtifactKind =
  | "brief"
  | "plan"
  | "design_spec"
  | "copy_deck"
  | "source_code"
  | "test_report";

/** A versioned output produced by an agent and stored for other agents. */
export interface Artifact {
  id: string;
  projectId: string;
  kind: ArtifactKind;
  version: number;
  producedBy: AgentRole;
  /** Structured payload; shape depends on `kind`. */
  content: unknown;
  createdAt: string;
}

/** A unit of work the Manager assigns to one agent. */
export interface AgentTask {
  id: string;
  projectId: string;
  runId: string;
  assignedTo: Exclude<AgentRole, "manager">;
  instruction: string;
  /** Artifacts the agent may read to do its work. */
  inputArtifactIds: string[];
  status: TaskStatus;
  /** Number of times this task has been sent back for revision. */
  revision: number;
}

export interface AgentResult {
  taskId: string;
  status: Extract<TaskStatus, "succeeded" | "failed" | "needs_revision">;
  outputArtifactIds: string[];
  /** Human-readable summary or failure reason. */
  notes: string;
}

/** What every concrete agent must implement. */
export interface Agent {
  role: Exclude<AgentRole, "manager">;
  execute(task: AgentTask): Promise<AgentResult>;
}
