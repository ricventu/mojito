import { useQuery } from "@tanstack/react-query";
import { messagesQuery } from "@/lib/terminal/messages";

export function useMessages(host: string | null, sessionId: string, enabled: boolean) {
  return useQuery({ ...messagesQuery(host, sessionId), enabled });
}
