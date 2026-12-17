import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Settings } from "@mojito/shared";
import { useSettings } from "@/hooks/useSettings";
import { apiJson } from "@/lib/api";
import { currentList } from "@/lib/listEdit";
import { qk } from "@/lib/queryKeys";

type ListKey = "favorites" | "quickPrompts";
type Item<K extends ListKey> = Settings[K][number];

export interface SettingsList<T> {
  /** `undefined` until settings have loaded: there is no list to edit, and `save` refuses. */
  list: T[] | undefined;
  /**
   * Applies `update` to the current list (the newest queued write, else the cache) and
   * queues the PUT. Resolves `true` once the server has the list; `false` when nothing was
   * sent (settings not loaded, or no change) or the PUT failed, which has been toasted.
   */
  save(update: (current: T[]) => T[]): Promise<boolean>;
}

/**
 * One ordered list of the settings, which a PUT replaces whole. Writes queue in one mutation
 * scope, so the PUTs land in order, and each is computed from the write queued before it rather
 * than from a list a refetch may have replaced. What is shown is the newest queued list, then the
 * server's answer. A failure toasts; once the queue drains the settings are re-read either way.
 */
export function useSettingsList<K extends ListKey>(key: K, mutationKey: readonly string[], failure: string): SettingsList<Item<K>> {
  type List = Item<K>[];
  const qc = useQueryClient();
  const pending = { mutationKey, status: "pending" } as const;
  const cached = useSettings().data?.[key] as List | undefined;
  const queued = useMutationState({ filters: pending, select: (m) => m.state.variables as List });

  const write = useMutation({
    mutationKey,
    scope: { id: key },
    mutationFn: (list: List) => apiJson<Settings>("/api/settings", "PUT", { [key]: list }),
    onSuccess: (settings) => qc.setQueryData(qk.settings, settings),
    onError: (e) => toast.error(e instanceof Error ? e.message : failure),
    // This write is still counted: 1 means it is the last one queued.
    onSettled: () => {
      if (qc.isMutating({ mutationKey }) === 1) void qc.invalidateQueries({ queryKey: qk.settings });
    },
  });

  const save = (update: (current: List) => List) => {
    const writes = qc
      .getMutationCache()
      .findAll(pending)
      .map((m) => m.state.variables as List);
    const current = currentList(qc.getQueryData<Settings>(qk.settings)?.[key] as List | undefined, writes);
    if (current === undefined) return Promise.resolve(false);
    const next = update(current);
    if (next === current) return Promise.resolve(false);
    return write.mutateAsync(next).then(
      () => true,
      () => false,
    );
  };

  return { list: currentList(cached, queued), save };
}
