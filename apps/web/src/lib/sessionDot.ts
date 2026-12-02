import type { SessionState } from "@mojito/shared";

/** A session's state as a dot (sidebar, desk's Sessions list, palette): its label and its fill token. */
export const SESSION_DOT: Record<SessionState, { label: string; className: string }> = {
  starting: { label: "Starting", className: "bg-info" },
  running: { label: "Running", className: "bg-success" },
  "needs-input": { label: "Needs you", className: "bg-attention" },
  idle: { label: "Idle", className: "bg-muted-foreground/40" },
  ended: { label: "Ended", className: "bg-muted-foreground/40" },
};
