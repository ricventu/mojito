import type { PeerSnapshot, SessionMeta, TaskRecord } from "./types";

export type MojitoEvent =
  | { type: "session.updated"; session: SessionMeta }
  | { type: "session.removed"; id: string }
  | { type: "task.updated"; task: TaskRecord }
  | { type: "tickets.changed" }
  | { type: "settings.updated" }
  /** A project was created, edited or deleted. */
  | { type: "projects.changed" }
  /** A schedule was created, edited, deleted or fired. */
  | { type: "schedules.changed" }
  | { type: "notes.changed"; sessionId: string }
  /** A quick prompt was added, edited, moved or deleted, here or by a peer's merge. */
  | { type: "quickPrompts.changed" }
  /** A peer's snapshot changed (connected, a session moved, went offline). Without `ended`: those did not. */
  | { type: "peers.updated"; peer: PeerSnapshot };
