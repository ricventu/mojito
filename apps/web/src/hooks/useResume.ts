import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { PeersAnswer, SessionMeta } from "@mojito/shared";
import { apiJson } from "@/lib/api";
import { endedActionError } from "@/lib/endedSessions";
import { hostApi } from "@/lib/host";
import { withPeerSession } from "@/lib/peers";
import { qk } from "@/lib/queryKeys";

/**
 * Resume an ended session on its own node, `host` null being this one
 * (`POST /api/sessions/:id/resume`): claude starts again on its own conversation, under the same id.
 * `onResumed` gets the new row.
 */
export function useResume(host: string | null, id: string, onResumed?: (session: SessionMeta) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson<{ session: SessionMeta }>(hostApi(host, `/api/sessions/${encodeURIComponent(id)}/resume`), "POST"),
    onSuccess: ({ session }) => {
      if (host === null) void qc.invalidateQueries({ queryKey: qk.sessions });
      else qc.setQueryData<PeersAnswer>(qk.peers, (answer) => withPeerSession(answer, host, session));
      onResumed?.(session);
    },
    onError: (e) => toast.error(endedActionError(e, host)),
  });
}
