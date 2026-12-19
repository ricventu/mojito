import { ApiError } from "@/lib/api";
import type { BoardSession } from "@/lib/board";

/**
 * "Remove all"'s second tap: how many, and on which machines when not only here, since it forgets
 * the other nodes' sessions too.
 */
export function removeAllLabel(ended: BoardSession[]): string {
  const hosts = [...new Set(ended.map((s) => s.host ?? null))];
  if (hosts.length > 1) return `Remove ${ended.length} on ${hosts.length} machines?`;
  return hosts[0] ? `Remove ${ended.length} on ${hosts[0]}?` : `Remove ${ended.length}?`;
}

/**
 * Why a Resume or a Remove failed. A peer on an older Mojito lacks the route: the relay's catch-all
 * 404 ("not found"), told from the peer's own "session not found: <id>" by its words.
 */
export function endedActionError(e: unknown, host: string | null): string {
  if (host !== null && e instanceof ApiError && e.status === 404 && e.message === "not found") {
    return `${host} runs an older Mojito, update it to do this there`;
  }
  return e instanceof Error ? e.message : "unknown error";
}
