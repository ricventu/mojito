import { useQuery } from "@tanstack/react-query";
import type { MessagesAnswer } from "@mojito/shared";
import { apiFetch } from "@/lib/api";
import { hostApi } from "@/lib/host";
import { messageKeys } from "@/lib/queryKeys";
import { messagesPath } from "@/lib/terminal/messages";

/**
 * What claude said last in a session, on its host. A snapshot, as the screen's text beside it: read
 * when the sheet opens and never again under the reader. No retry: the sheet has the screen to show.
 */
export function useMessages(host: string | null, sessionId: string, enabled: boolean) {
  return useQuery({
    queryKey: messageKeys.list(host, sessionId),
    queryFn: () => apiFetch<MessagesAnswer>(hostApi(host, messagesPath(sessionId))),
    enabled,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
