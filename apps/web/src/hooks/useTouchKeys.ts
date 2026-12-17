import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { TOUCH_KEY_IDS, type Settings, type TouchKeyId } from "@mojito/shared";
import { useSettings } from "@/hooks/useSettings";
import { apiJson } from "@/lib/api";
import { qk, touchKeysMutationKey } from "@/lib/queryKeys";

export interface TouchKeys {
  /** The order in force: the newest queued write's, else this node's stored one, else the shipped one. */
  order: readonly TouchKeyId[];
  /** Settings have loaded. */
  ready: boolean;
  save(order: TouchKeyId[]): void;
}

/**
 * The touch key row's order (RIC-659). Writes queue in one scope, so moves made in a row land in
 * order, and the newest queued one is what shows. A failure toasts and re-reads the settings.
 */
export function useTouchKeys(): TouchKeys {
  const qc = useQueryClient();
  const settings = useSettings();
  const queued = useMutationState({
    filters: { mutationKey: touchKeysMutationKey, status: "pending" },
    select: (m) => m.state.variables as TouchKeyId[],
  });
  const write = useMutation({
    mutationKey: touchKeysMutationKey,
    scope: { id: "touchKeys" },
    mutationFn: (order: TouchKeyId[]) => apiJson<Settings>("/api/settings", "PUT", { touchKeys: { order } }),
    onSuccess: (next) => qc.setQueryData(qk.settings, next),
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Saving the touch keys failed");
      void qc.invalidateQueries({ queryKey: qk.settings });
    },
  });
  const order = queued.at(-1) ?? settings.data?.touchKeys?.order ?? TOUCH_KEY_IDS;
  return { order, ready: settings.data !== undefined, save: (next) => write.mutate(next) };
}
