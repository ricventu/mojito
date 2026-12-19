import { useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { PeersAnswer, SessionMeta } from "@mojito/shared";
import { UNDO_MS } from "@/hooks/useQuickDone";
import { apiJson } from "@/lib/api";
import { looseKey, type BoardSession } from "@/lib/board";
import { DeferredActions } from "@/lib/deferred";
import { endedActionError } from "@/lib/endedSessions";
import { removeById } from "@/lib/eventCache";
import { hostApi } from "@/lib/host";
import { withoutPeerEnded } from "@/lib/peers";
import { qk } from "@/lib/queryKeys";
import { sessionName } from "@/lib/sidebar";

// One for the app, as the quick Done's: leaving the board must neither drop nor run a pending Remove.
const removals = new DeferredActions();

/** The ended sessions (`looseKey`) a Remove has taken off the board: waiting out the Undo, or being forgotten. */
export function useRemovingSessions(): ReadonlySet<string> {
  return useSyncExternalStore(removals.subscribe, removals.snapshot);
}

/**
 * Has the session's own node forget it, and takes the row out of the cache at once: a peer's event
 * comes back through two servers, and until then the row would show again.
 */
export async function forgetSession(qc: QueryClient, session: BoardSession): Promise<void> {
  const { id, host } = session;
  await apiJson<unknown>(hostApi(host ?? null, `/api/sessions/${encodeURIComponent(id)}/remove`), "POST");
  if (host === undefined) qc.setQueryData<SessionMeta[]>(qk.sessions, (list) => list && removeById(list, id));
  else qc.setQueryData<PeersAnswer>(qk.peers, (answer) => withoutPeerEnded(answer, host, id));
}

/**
 * An ended row's Remove, here or on a peer: the row leaves at once, a toast offers Undo, and only once that has run
 * out does the server forget it — a removed session can no longer be resumed, and the button sat
 * one tap from Resume. A refusal brings the row back with an error toast.
 */
export function useRemoveSession(): (session: BoardSession) => void {
  const qc = useQueryClient();
  return (session) => {
    const key = looseKey(session);
    const name = session.kind === "ticket" && session.ticket ? session.ticket : sessionName(session);
    const scheduled = removals.schedule(
      key,
      async () => {
        try {
          await forgetSession(qc, session);
        } catch (e) {
          toast.error(`${name}: ${endedActionError(e, session.host ?? null)}`);
          void qc.invalidateQueries({ queryKey: session.host === undefined ? qk.sessions : qk.peers });
          throw e;
        }
      },
      UNDO_MS,
    );
    if (!scheduled) return;
    toast(`Removed ${name}`, {
      id: `remove-${key}`,
      duration: UNDO_MS,
      action: { label: "Undo", onClick: () => removals.undo(key) },
    });
  };
}
