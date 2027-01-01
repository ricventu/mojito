import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import type { PeersAnswer, SessionMeta } from "@mojito/shared";
import { apiJson } from "@/lib/api";
import { hostApi, sessionHref } from "@/lib/host";
import { qk } from "@/lib/queryKeys";
import { replyError, withPeerReply, withReply } from "@/lib/reply";

/** Answers a session from its row (`POST /api/sessions/:id/reply`), on the node it runs on. */
export function useReply(host: string | null, id: string, onSent: () => void) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (text: string) => apiJson<unknown>(hostApi(host, `/api/sessions/${encodeURIComponent(id)}/reply`), "POST", { text }),
    onSuccess: () => {
      onSent();
      if (host === null) qc.setQueryData<SessionMeta[]>(qk.sessions, (list) => withReply(list, id));
      else qc.setQueryData<PeersAnswer>(qk.peers, (answer) => withPeerReply(answer, host, id));
    },
    onError: (e) =>
      toast.error(`Not sent: ${replyError(e, host)}`, {
        action: { label: "Open terminal", onClick: () => void navigate(sessionHref(host, id)) },
      }),
  });
}
