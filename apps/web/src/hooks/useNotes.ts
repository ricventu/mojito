import { useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { NoteAdded, NoteBody, NotesAnswer, SessionNote } from "@mojito/shared";
import { UNDO_MS } from "@/hooks/useQuickDone";
import { apiFetch, apiJson } from "@/lib/api";
import { DeferredActions } from "@/lib/deferred";
import { hostApi } from "@/lib/host";
import { noteRemovalKey, pendingNote, noteRemovePath, notesError, notesPath } from "@/lib/notes";
import { noteKeys } from "@/lib/queryKeys";

/**
 * A session's notes on its host. `notes.changed` re-reads a local session's (`useEvents`); a peer's
 * is re-read when the panel opens and after each of this client's writes. No retry: an older peer
 * answers the catch-all 404, which no retry changes.
 */
export function useNotes(host: string | null, sessionId: string, enabled: boolean) {
  return useQuery({
    queryKey: noteKeys.list(host, sessionId),
    queryFn: () => apiFetch<NotesAnswer>(hostApi(host, notesPath(sessionId))),
    enabled,
    retry: false,
  });
}

/**
 * Keep a note: `Kept` with a `Show` that opens the panel, or `Already kept` for one already there.
 * `quietKept` drops the `Kept` toast, for the panel's own field: the new row says it already.
 */
export function useKeepNote(
  host: string | null,
  sessionId: string,
  onShow: () => void,
  { quietKept = false }: { quietKept?: boolean } = {},
) {
  const qc = useQueryClient();
  const mutation = useMutation<NoteAdded, Error, NoteBody>({
    mutationFn: (body) => apiJson<NoteAdded>(hostApi(host, notesPath(sessionId)), "POST", body),
    onSuccess: (added) => {
      if (added.existing) toast("Already kept");
      else if (!quietKept) toast("Kept", { action: { label: "Show", onClick: onShow } });
    },
    onError: (e) => toast.error(notesError(e, host)),
    onSettled: () => qc.invalidateQueries({ queryKey: noteKeys.list(host, sessionId) }),
  });
  const { mutate } = mutation;
  // A note whose Remove is still in its Undo window is brought back, not posted again: the pending
  // Remove would otherwise delete the re-add.
  const keep: typeof mutate = (body, options) => {
    const cached = qc.getQueryData<NotesAnswer>(noteKeys.list(host, sessionId))?.notes;
    const pending = pendingNote(cached, removals.snapshot(), body.kind, body.text);
    if (pending && removals.undo(noteRemovalKey(pending.sessionId, pending.id))) {
      toast.dismiss(`remove-note-${noteRemovalKey(pending.sessionId, pending.id)}`);
      if (!quietKept) toast("Kept", { action: { label: "Show", onClick: onShow } });
      options?.onSuccess?.({ note: pending }, body, undefined as never, undefined as never);
      return;
    }
    mutate(body, options);
  };
  return { ...mutation, mutate: keep };
}

// One for the app, as the session Remove's: leaving the terminal must neither drop nor run a pending Remove.
const removals = new DeferredActions();

/** The notes a Remove has hidden (`noteRemovalKey`): waiting out the Undo, or being deleted. */
export function useRemovingNotes(): ReadonlySet<string> {
  return useSyncExternalStore(removals.subscribe, removals.snapshot);
}

/**
 * A note's Remove: hidden at once, a toast offers Undo, and the server deletes it only once that has
 * run out. A refusal brings the note back with an error toast.
 */
export function useRemoveNote(host: string | null, sessionId: string): (note: SessionNote) => void {
  const qc = useQueryClient();
  return (note) => {
    // The note's own session id, as `visibleNotes` reads it.
    const key = noteRemovalKey(note.sessionId, note.id);
    const scheduled = removals.schedule(
      key,
      async () => {
        try {
          await apiJson<unknown>(hostApi(host, noteRemovePath(sessionId, note.id)), "POST");
          await qc.invalidateQueries({ queryKey: noteKeys.list(host, sessionId) });
        } catch (e) {
          toast.error(notesError(e, host));
          throw e;
        }
      },
      UNDO_MS,
    );
    if (!scheduled) return;
    toast("Note removed", {
      id: `remove-note-${key}`,
      duration: UNDO_MS,
      action: { label: "Undo", onClick: () => removals.undo(key) },
    });
  };
}
