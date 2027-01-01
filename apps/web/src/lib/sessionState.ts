import type { SessionMeta } from "@mojito/shared";
import { endLook } from "@/lib/endReason";

/** What a session's state is read from. */
export type Stateful = Pick<SessionMeta, "state" | "kind" | "endReason">;

export interface StateLook {
  /** The word, from the human's side: what the session is doing, or whose move it is. */
  word: string;
  /** The word's colour; on the `attention` fill for Needs you (`StateBadge`). */
  text: string;
  /** The dot's fill, and Working's halo: the two states a dot alone tells apart differ in shape too. */
  dot: string;
  /** More than the word says, for a tooltip: how a session ended. */
  description?: string;
}

const QUIET = { text: "text-muted-foreground", dot: "bg-muted-foreground/40" };

/**
 * A session's state in words and colours, everywhere one is shown (rows, the ticket page, the
 * terminal, the palette). Working and Your turn are never written out (`dotSaysState`): they only name
 * the dot for a screen reader. Idle reads "Your turn": claude has finished its turn, and "Idle" hid
 * sessions that were waiting for an answer. Amber is for a blocked one alone. A shell has no turns
 * (no hook ever moves it), so it only says what it is. An ended one says how, when that was not the
 * human's doing.
 */
export function stateLook(s: Stateful): StateLook {
  if (s.state === "ended") {
    const end = endLook(s.endReason);
    return { ...QUIET, word: end.label, ...(end.abnormal ? { text: "text-danger" } : {}), description: end.description };
  }
  if (s.kind === "shell") return { ...QUIET, word: "Shell" };
  switch (s.state) {
    case "starting":
      return { word: "Starting", text: "text-info", dot: "bg-info" };
    case "running":
      return { word: "Working", text: "text-success", dot: "bg-success-dot ring-2 ring-success-dot/30" };
    case "needs-input":
      return { word: "Needs you", text: "text-attention-foreground", dot: "bg-attention" };
    case "idle":
      return { word: "Your turn", text: "text-foreground", dot: "bg-foreground" };
  }
}

/**
 * Whether the dot is all that shows a session's state: Working and Your turn, which nearly every
 * session is in. Written out they were often untrue (a fresh session at its prompt read Working, one
 * with a shell still at work Your turn). The rest keep their word: Needs you must stand out, Starting
 * passes, a shell has no state at all.
 */
export function dotSaysState(s: Pick<SessionMeta, "state" | "kind">): boolean {
  return s.kind !== "shell" && (s.state === "running" || s.state === "idle");
}
