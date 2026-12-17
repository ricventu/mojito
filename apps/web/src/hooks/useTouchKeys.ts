import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Settings, TouchKeyId } from "@mojito/shared";
import { useSettings } from "@/hooks/useSettings";
import { apiJson } from "@/lib/api";
import { qk, touchKeysMutationKey } from "@/lib/queryKeys";
import { orderInForce } from "@/lib/terminal/accessoryKeys";

export interface TouchKeys {
  /** The order in force (`orderInForce`); null until the settings have answered. */
  order: readonly TouchKeyId[] | null;
  /** Settings have loaded. */
  ready: boolean;
  save(order: TouchKeyId[]): void;
}

/**
 * The touch key row's order (RIC-659). Writes queue in one scope, so moves made in a row land in
 * order, and the newest queued one is what shows; `useEvents` leaves the settings alone meanwhile (a
 * refetch could show an older order, the base of the next move), and the queue re-reads them once it
 * drains. A failure toasts.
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
    onError: (e) => toast.error(e instanceof Error ? e.message : "Saving the touch keys failed"),
    // This write is still counted: 1 means it is the last one queued.
    onSettled: () => {
      if (qc.isMutating({ mutationKey: touchKeysMutationKey }) === 1) void qc.invalidateQueries({ queryKey: qk.settings });
    },
  });
  const order = orderInForce({
    queued,
    loaded: settings.data !== undefined,
    failed: settings.isError,
    stored: settings.data?.touchKeys ?? null,
  });
  return { order, ready: settings.data !== undefined, save: (next) => write.mutate(next) };
}
