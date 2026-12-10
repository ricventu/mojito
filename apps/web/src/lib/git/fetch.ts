import { ApiError } from "@/lib/api";

/**
 * Why Reload's fetch failed, as the graph page says it. The graph is read anyway, from what the
 * last fetch saw. A peer on an older Mojito has no fetch route: the relay's catch-all 404, told
 * from the peer's own "project not found" by its words.
 */
export function fetchFailure(e: unknown, host: string | null): string {
  if (host !== null && e instanceof ApiError && e.status === 404 && !e.message.startsWith("project not found")) {
    return `${host} runs an older Mojito`;
  }
  return e instanceof Error && e.message ? e.message : "unknown error";
}
