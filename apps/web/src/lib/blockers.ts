import type { TicketBlocker } from "@mojito/shared";

/** How long Launch waits to hear whether the ticket is blocked: Linear being slow must not hold it. */
export const BLOCKERS_TIMEOUT_MS = 5_000;

/** What the launch form knows about the tickets blocking its own (RIC-666). */
export type BlockCheck =
  | { kind: "checking" }
  | { kind: "clear" }
  | { kind: "blocked"; blockers: TicketBlocker[] }
  | { kind: "unknown" };

/** A failed read is `unknown`, never `clear`; one that fails after a good one keeps what was read. */
export function blockCheck(read: { data: TicketBlocker[] | undefined; isError: boolean }): BlockCheck {
  if (read.data) return read.data.length > 0 ? { kind: "blocked", blockers: read.data } : { kind: "clear" };
  return { kind: read.isError ? "unknown" : "checking" };
}

/** The Launch button's words. `guarded`: a warning stands above it, so it takes two taps. */
export function launchLabel(s: { launching: boolean; checking: boolean; armed: boolean; guarded: boolean }): string {
  if (s.launching) return "Launching…";
  if (s.checking) return "Checking blockers…";
  if (s.armed) return "Tap again to launch";
  return s.guarded ? "Launch anyway" : "Launch";
}
