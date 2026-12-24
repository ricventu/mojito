import { NO_CONVERSATION } from "@mojito/shared";
import { ApiError } from "@/lib/api";
import { OLDER_MOJITO } from "@/lib/commandSync";

export function messagesPath(sessionId: string): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/messages`;
}

/** Why there are no messages to show, in the line over the screen's text that stands in for them. */
export function messagesProblem(e: unknown, host: string | null): string {
  if (e instanceof ApiError && e.status === 404) {
    if (e.message === NO_CONVERSATION) return "No messages yet";
    // The relay's catch-all: the peer has no such route.
    if (host !== null && e.message === "not found") return `${host} ${OLDER_MOJITO}`;
  }
  return "Could not read the messages";
}
