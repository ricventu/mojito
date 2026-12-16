import { useQuery } from "@tanstack/react-query";
import type { MachineStatus } from "@mojito/shared";
import { apiFetch } from "@/lib/api";
import { hostApi } from "@/lib/host";
import { machineKeys } from "@/lib/queryKeys";

const POLL_MS = 5_000;

/** One host's CPU, memory, disk and network, polled while the page is open and visible. Off for an offline peer. */
export function useMachine(host: string | null, enabled: boolean) {
  return useQuery({
    queryKey: machineKeys.status(host),
    queryFn: () => apiFetch<MachineStatus>(hostApi(host, "/api/machine")),
    enabled,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });
}
