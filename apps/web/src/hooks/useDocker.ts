import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { DockerAction, DockerActionResult, DockerAnswer, DockerTarget } from "@mojito/shared";
import { apiFetch, apiJson } from "@/lib/api";
import { dockerActionPath, dockerError } from "@/lib/docker";
import { hostApi } from "@/lib/host";
import { dockerKeys } from "@/lib/queryKeys";

const POLL_MS = 5_000;

/** One host's containers, polled while the page is open and visible. Off (`enabled` false) for an offline peer. */
export function useDockerList(host: string | null, enabled: boolean) {
  return useQuery({
    queryKey: dockerKeys.list(host),
    queryFn: () => apiFetch<DockerAnswer>(hostApi(host, "/api/docker")),
    enabled,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export interface DockerActionVars {
  target: DockerTarget;
  action: DockerAction;
  /** A remove only: also delete the volumes no other container mounts. */
  volumes?: boolean;
  /** The container's or stack's name, for the toasts. */
  label: string;
}

/** Start, Stop or Delete on one host; the list is re-read whatever the outcome. */
export function useDockerAction(host: string | null) {
  const qc = useQueryClient();
  return useMutation<DockerActionResult, Error, DockerActionVars>({
    mutationFn: ({ target, action, volumes }) =>
      apiJson<DockerActionResult>(dockerActionPath(host, target, action), "POST", action === "remove" ? { volumes: !!volumes } : undefined),
    onSuccess: ({ keptVolumes }, { action, label }) => {
      if (action !== "remove") return;
      const kept = keptVolumes?.length ? `; kept ${keptVolumes.join(", ")} (in use)` : "";
      toast.success(`Deleted ${label}${kept}`);
    },
    onError: (e, { label }) => {
      toast.error(`${label}: ${dockerError(e, host)}`);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: dockerKeys.list(host) }),
  });
}
