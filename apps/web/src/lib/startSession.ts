import type { BoardSession } from "@/lib/board";
import { looseKey } from "@/lib/board";
import type { WaitingSession } from "@/lib/peers";

/** The last terminal opened in this browser, as its `looseKey`. */
export const LAST_SESSION_KEY = "mojito-last-session";

/**
 * What a desktop opens beside the list when Mojito starts: the agent that has waited longest for the human, else
 * the terminal they were last in, while it lives. Otherwise nothing: any other pick would be a guess.
 */
export function startSession(waiting: WaitingSession[], live: BoardSession[], last: string | null): { host: string | null; id: string } | null {
  const first = waiting[0];
  if (first) return { host: first.host, id: first.session.id };
  const back = live.find((s) => looseKey(s) === last);
  return back ? { host: back.host ?? null, id: back.id } : null;
}
