import type { SessionMeta, TicketSummary } from "@mojito/shared";

/** The session whose terminal is on screen: the same id on two instances is two sessions. */
export interface CurrentSession {
  /** The peer's name, `null` for this instance. */
  host: string | null;
  id: string;
}

export function isCurrent(current: CurrentSession | undefined, host: string | null, id: string): boolean {
  return current !== undefined && current.host === host && current.id === id;
}

/**
 * The palette's two parts of a session: the ticket id and its title from the tickets cache (empty when the
 * ticket is no longer listed), or the session's name (`sessionName`) alone.
 */
export function sessionLabel(
  s: SessionMeta,
  tickets: Pick<TicketSummary, "identifier" | "title">[],
): { primary: string; secondary: string } {
  if (s.kind === "ticket" && s.ticket !== null) {
    return { primary: s.ticket, secondary: tickets.find((t) => t.identifier === s.ticket)?.title ?? "" };
  }
  return { primary: sessionName(s), secondary: "" };
}

/**
 * What a session with no ticket is called: claude's name for it (`/rename`, else its automatic
 * title, read from tmux by the server), else its kind. A ticket session is called by its ticket.
 */
export function sessionName(s: SessionMeta): string {
  return s.title ?? (s.kind === "shell" ? "Shell" : "Claude");
}

/**
 * Whether the sidebar's dot is enough for a session's state: Working (green) and Your turn (the
 * foreground), which nearly every row is in. As words they only took the name's room. The rest keep
 * theirs: Needs you must stand out, Starting passes, a shell has no state at all.
 */
export function dotSaysState(s: Pick<SessionMeta, "state" | "kind">): boolean {
  return s.kind !== "shell" && (s.state === "running" || s.state === "idle");
}
