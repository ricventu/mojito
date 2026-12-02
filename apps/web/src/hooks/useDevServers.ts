import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { DevServersAnswer, DevServerStopResult } from "@mojito/shared";
import { apiFetch, apiJson } from "@/lib/api";
import { devServerError, devServerStopPath } from "@/lib/devServers";
import { hostApi } from "@/lib/host";
import { devServerKeys } from "@/lib/queryKeys";

const POLL_MS = 5_000;

/** One host's dev servers, polled while the page is open and visible. Off for an offline peer. */
export function useDevServers(host: string | null, enabled: boolean) {
  return useQuery({
    queryKey: devServerKeys.list(host),
    queryFn: () => apiFetch<DevServersAnswer>(hostApi(host, "/api/devservers")),
    enabled,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

/** Stop on one host; the list is re-read whatever the outcome. */
export function useStopDevServer(host: string | null) {
  const qc = useQueryClient();
  return useMutation<DevServerStopResult, Error, { pid: number; label: string }>({
    mutationFn: ({ pid }) => apiJson<DevServerStopResult>(devServerStopPath(host, pid), "POST"),
    onSuccess: ({ forced }, { label }) => {
      toast.success(forced ? `Stopped ${label} (it had to be killed)` : `Stopped ${label}`);
    },
    onError: (e, { label }) => {
      toast.error(`${label}: ${devServerError(e, host)}`);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: devServerKeys.list(host) }),
  });
}
