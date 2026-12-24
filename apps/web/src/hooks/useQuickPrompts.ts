import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { listedQuickPrompts, type QuickPrompt, type QuickPromptDraft, type QuickPromptsAnswer } from "@mojito/shared";
import { apiFetch, apiJson } from "@/lib/api";
import { qk } from "@/lib/queryKeys";

export interface QuickPrompts {
  /** In this node's order; `undefined` until they have been read. */
  items: QuickPrompt[] | undefined;
  error: Error | null;
  /** The three reject with the server's words, for the form to show. */
  add(draft: QuickPromptDraft): Promise<void>;
  edit(id: string, draft: QuickPromptDraft): Promise<void>;
  remove(id: string): Promise<void>;
  /** One step within its group; toasts its own failure. */
  move(id: string, delta: -1 | 1): void;
}

/**
 * The quick prompts (RIC-671), this instance's, for its own sessions and a peer's alike. Each write is
 * one prompt, sent in order in one scope and answered with the whole list: a prompt that arrived from a
 * peer meanwhile is never overwritten by a list this page held.
 */
export function useQuickPrompts(): QuickPrompts {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: qk.quickPrompts, queryFn: () => apiFetch<QuickPromptsAnswer>("/api/quick-prompts") });
  const items = useMemo(() => data && listedQuickPrompts(data.items), [data]);
  const { mutateAsync } = useMutation({
    scope: { id: "quickPrompts" },
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => apiJson<QuickPromptsAnswer>(`/api/quick-prompts${path}`, "POST", body),
    onSuccess: (answer) => qc.setQueryData(qk.quickPrompts, answer),
  });
  const send = async (path: string, body?: unknown) => void (await mutateAsync({ path, body }));
  return {
    items,
    error,
    add: (draft) => send("", draft),
    edit: (id, draft) => send(`/${id}`, draft),
    remove: (id) => send(`/${id}/remove`),
    move: (id, delta) => {
      send(`/${id}/move`, { delta }).catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Moving the quick prompt failed"));
    },
  };
}
