import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { DoctlAnswer, DoctlLogin, DoctlLoginResult, DoctlLoginStatus } from "@mojito/shared";
import { apiFetch, apiJson } from "@/lib/api";
import { loginEnded } from "@/lib/doctlLogin";
import { hostApi } from "@/lib/host";
import { doctlKeys } from "@/lib/queryKeys";

/** One host's DigitalOcean accounts, read when the card opens and on each return to the page. Off for an offline peer. */
export function useDoctlAccounts(host: string | null, enabled: boolean) {
  return useQuery({
    queryKey: doctlKeys.list(host),
    queryFn: () => apiFetch<DoctlAnswer>(hostApi(host, "/api/doctl")),
    enabled,
    refetchOnWindowFocus: "always",
    retry: false,
  });
}

/**
 * The login the sheet works on: a query though it is a POST, as `useAwsLoginLink` (the host answers the login
 * already waiting). Never re-read by itself; `renew` drops it for a new one.
 */
export function useDoctlLoginLink(host: string | null, account: string, isNew: boolean) {
  const fresh = useRef(false);
  const link = useQuery({
    queryKey: doctlKeys.login(host, account, isNew),
    queryFn: () => apiJson<DoctlLogin>(hostApi(host, "/api/doctl/logins"), "POST", { account, fresh: fresh.current, new: isNew || undefined }),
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
 * Where a login is, asked every 2 s while it waits: a browser on the machine itself finishes it with no paste. A poll
 * that fails is asked again; only the host's answer, or its 404, ends it (`loginEnded`).
 */
export function useDoctlLoginStatus(host: string | null, id: string | undefined) {
  return useQuery({
    queryKey: doctlKeys.status(host, id ?? ""),
    queryFn: () => apiFetch<DoctlLoginStatus>(hostApi(host, `/api/doctl/logins/${encodeURIComponent(id ?? "")}`)),
    enabled: id !== undefined,
    refetchInterval: (q) => ((q.state.data && q.state.data.state !== "waiting") || loginEnded(undefined, q.state.error, host) ? false : 2_000),
    gcTime: 0,
    refetchOnWindowFocus: "always",
    retry: false,
  });
}

/**
 * Hands the address over. The whole list is re-read. `onSignedIn` runs from the mutation itself, so it also
 * does once the sheet is closed.
 */
export function useDoctlCallback(host: string | null, onSignedIn: (result: DoctlLoginResult) => void) {
  const qc = useQueryClient();
  return useMutation<DoctlLoginResult, Error, { id: string; address: string }>({
    mutationFn: ({ id, address }) => apiJson(hostApi(host, `/api/doctl/logins/${encodeURIComponent(id)}/callback`), "POST", { address }),
    onSuccess: (result) => onSignedIn(result),
    onSettled: () => void qc.invalidateQueries({ queryKey: doctlKeys.list(host) }),
  });
}

/** The toast of a sign-in that needs no more words. */
export function signedInToast(account: string) {
  toast.success(`Signed in to ${account}`);
}
