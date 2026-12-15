import { useQuery } from "@tanstack/react-query";
import type { DocFile, DocList } from "@mojito/shared";
import { apiFetch } from "@/lib/api";
import { hostApi } from "@/lib/host";
import { docKeys } from "@/lib/queryKeys";

/** `host` is a peer's name (null: this instance); a peer's calls go through the relay. */
const base = (host: string | null, project: string) =>
  hostApi(host, `/api/projects/${encodeURIComponent(project)}/docs`);

/** What picks the worktree the server reads: the ticket, else the branch (both is a 400). */
function pick(ticket: string | null, branch: string | null): URLSearchParams {
  return new URLSearchParams(ticket ? { ticket } : branch ? { branch } : {});
}

// Both reads are snapshots: never refetched behind the reader's back, and dropped once the page
// unmounts (`gcTime: 0`), so each entry to the page reads afresh. Reload resets them.
const snapshot = { staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false } as const;

/** A project's documents, with the ticket's own listed apart, or those of `branch`'s worktree. */
export function useDocList(host: string | null, project: string, ticket: string | null, branch: string | null) {
  return useQuery({
    queryKey: docKeys.list(host, project, ticket, branch),
    queryFn: () => {
      const params = pick(ticket, branch).toString();
      return apiFetch<DocList>(`${base(host, project)}${params ? `?${params}` : ""}`);
    },
    ...snapshot,
  });
}

/** One document, when `path` is set. */
export function useDocFile(host: string | null, project: string, ticket: string | null, branch: string | null, path: string | null) {
  return useQuery({
    queryKey: docKeys.file(host, project, ticket, branch, path ?? ""),
    queryFn: () => {
      const params = pick(ticket, branch);
      params.set("path", path!);
      return apiFetch<DocFile>(`${base(host, project)}/file?${params}`);
    },
    enabled: path !== null,
    ...snapshot,
  });
}
