import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AwsAnswer, AwsLogin } from "@mojito/shared";
import { apiFetch, apiJson } from "@/lib/api";
import { hostApi } from "@/lib/host";
import { awsKeys } from "@/lib/queryKeys";

/** One host's AWS profiles, read when the card opens and on each return to the page. Off for an offline peer. */
export function useAwsProfiles(host: string | null, enabled: boolean) {
  return useQuery({
    queryKey: awsKeys.list(host),
    queryFn: () => apiFetch<AwsAnswer>(hostApi(host, "/api/aws")),
    enabled,
    refetchOnWindowFocus: "always",
    retry: false,
  });
}

/**
 * The login the sheet works on. A query though it is a POST: the host answers the login already waiting,
 * so asking twice is harmless. Never re-read by itself: the link must stay the one that was opened.
 */
export function useAwsLoginLink(host: string | null, profile: string) {
  return useQuery({
    queryKey: awsKeys.login(host, profile),
    queryFn: () => apiJson<AwsLogin>(hostApi(host, "/api/aws/logins"), "POST", { profile }),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

/** Hands the code over. The whole list is re-read: profiles on the same session are signed in together. */
export function useAwsCode(host: string | null, profile: string, onDone: () => void) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, { id: string; code: string }>({
    mutationFn: ({ id, code }) => apiJson(hostApi(host, `/api/aws/logins/${encodeURIComponent(id)}/code`), "POST", { code }),
    onSuccess: () => {
      toast.success(`Signed in to ${profile}`);
      onDone();
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: awsKeys.list(host) }),
  });
}
