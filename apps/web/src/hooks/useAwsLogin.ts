import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AwsAnswer, AwsLogin, AwsLoginResult } from "@mojito/shared";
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
 * `renew` drops that login for a new one, its link having gone stale. `newRegion`: the login creates the profile.
 */
export function useAwsLoginLink(host: string | null, profile: string, newRegion: string | null) {
  const fresh = useRef(false);
  const link = useQuery({
    queryKey: awsKeys.login(host, profile, newRegion),
    queryFn: () => apiJson<AwsLogin>(hostApi(host, "/api/aws/logins"), "POST", { profile, fresh: fresh.current, region: newRegion ?? undefined }),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  async function renew() {
    fresh.current = true;
    try {
      await link.refetch();
    } finally {
      fresh.current = false;
    }
  }
  return { link, renew };
}

/**
 * Hands the code over. The whole list is re-read: profiles on the same session are signed in together.
 * `onSignedIn` runs from the mutation itself, so it also does once the sheet is closed: the warning is its own to show.
 */
export function useAwsCode(host: string | null, profile: string, onSignedIn: (result: AwsLoginResult) => void) {
  const qc = useQueryClient();
  return useMutation<AwsLoginResult, Error, { id: string; code: string }>({
    mutationFn: ({ id, code }) => apiJson(hostApi(host, `/api/aws/logins/${encodeURIComponent(id)}/code`), "POST", { code }),
    onSuccess: (result) => {
      if (!result.warning) toast.success(`Signed in to ${profile}`);
      onSignedIn(result);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: awsKeys.list(host) }),
  });
}
