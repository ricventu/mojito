import { queryOptions } from "@tanstack/react-query";
import { NO_CONVERSATION, type MessagesAnswer } from "@mojito/shared";
import { ApiError, apiFetch } from "@/lib/api";
import { OLDER_MOJITO } from "@/lib/commandSync";
import { hostApi } from "@/lib/host";
import { messageKeys } from "@/lib/queryKeys";

/** Past the relay's own 30 s, so a slow peer's answer is the relay's to give. */
const MESSAGES_TIMEOUT_MS = 35_000;

export function messagesPath(sessionId: string): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/messages`;
}

/**
 * What claude said last in a session, on its host. A snapshot, as the screen's text beside it: read
 * when the sheet opens and never again under the reader. No retry: the sheet has the screen to show.
 * It runs offline too: paused, it would leave the sheet waiting for good instead of failing.
 */
export function messagesQuery(host: string | null, sessionId: string) {
  return queryOptions({
    queryKey: messageKeys.list(host, sessionId),
    queryFn: () => apiFetch<MessagesAnswer>(hostApi(host, messagesPath(sessionId)), { signal: AbortSignal.timeout(MESSAGES_TIMEOUT_MS) }),
    networkMode: "always",
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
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

/** When claude said it: the time, and the day unless it is today. */
export function messageTime(at: string, now: Date): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}
