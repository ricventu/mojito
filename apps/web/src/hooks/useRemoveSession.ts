import { useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { SessionMeta } from "@mojito/shared";
import { UNDO_MS } from "@/hooks/useQuickDone";
import { apiFetch } from "@/lib/api";
import { DeferredActions } from "@/lib/deferred";
import { qk } from "@/lib/queryKeys";
import { sessionName } from "@/lib/sidebar";

// One for the app, as the quick Done's: leaving the board must neither drop nor run a pending Remove.
const removals = new DeferredActions();

/** The ended sessions a Remove has taken off the board: waiting out the Undo, or being forgotten. */
export function useRemovingSessions(): ReadonlySet<string> {
  return useSyncExternalStore(removals.subscribe, removals.snapshot);
}

/**
 * An ended row's Remove: the row leaves at once, a toast offers Undo, and only once that has run
 * out does the server forget it — a removed session can no longer be resumed, and the button sat
 * one tap from Resume. A refusal brings the row back with an error toast.
 */
export function useRemoveSession(): (session: SessionMeta) => void {
  const qc = useQueryClient();
  return (session) => {
    const { id } = session;
    const name = session.kind === "ticket" && session.ticket ? session.ticket : sessionName(session);
    const scheduled = removals.schedule(
      id,
      async () => {
        try {
          await apiFetch<unknown>(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
          await qc.invalidateQueries({ queryKey: qk.sessions });
        } catch (e) {
          toast.error(`${name}: ${e instanceof Error ? e.message : "Remove failed"}`);
          throw e;
        }
      },
      UNDO_MS,
    );
    if (!scheduled) return;
    toast(`Removed ${name}`, {
      id: `remove-${id}`,
      duration: UNDO_MS,
      action: { label: "Undo", onClick: () => removals.undo(id) },
    });
  };
}
