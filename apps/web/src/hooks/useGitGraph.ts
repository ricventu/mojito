import { useCallback } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { BranchChanges, CommitDetails, CommitDiff, GitGraphPage } from "@mojito/shared";
import { apiFetch, apiJson } from "@/lib/api";
import { hostApi } from "@/lib/host";
import { gitKeys } from "@/lib/queryKeys";

/** `host` is a peer's name (null: this instance); a peer's calls go through the relay. */
const base = (host: string | null, project: string) =>
  hostApi(host, `/api/projects/${encodeURIComponent(project)}/git`);

/**
 * Reload's `git fetch` on the host: the graph's remote branches are only as fresh as the last
 * fetch, and a merge made on the remote's web UI moves none of them until one runs.
 */
export const fetchRemote = (host: string | null, project: string) => apiJson<{ ok: true }>(`${base(host, project)}/fetch`, "POST");

/**
 * A project's graph, one page of commits at a time; the next page skips what is loaded. A snapshot:
 * never refetched behind the reader's back. A reload or another ticket or branch is another query, so a late
 * page of the old one cannot land in the new one. `gcTime: 0` drops it once nothing reads it, so
 * each entry to the page is a fresh read rather than the pages cached on the last visit.
 */
export function useGitGraph(host: string | null, project: string, ticket: string | null, branch: string | null) {
  return useInfiniteQuery({
    queryKey: gitKeys.graph(host, project, ticket, branch),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ skip: String(pageParam) });
      if (ticket) params.set("ticket", ticket);
      if (branch) params.set("branch", branch);
      return apiFetch<GitGraphPage>(`${base(host, project)}/graph?${params}`);
    },
    initialPageParam: 0,
    // Raw page lengths, not the deduplicated rows (`pageCommits`): that is what `--skip` counts.
    getNextPageParam: (last, pages) =>
      last.hasMore ? pages.reduce((n, p) => n + p.commits.length, 0) : undefined,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** One commit's details; a commit never changes. */
export function useCommit(host: string | null, project: string, hash: string | null) {
  return useQuery({
    queryKey: gitKeys.commit(host, project, hash ?? ""),
    queryFn: () => apiFetch<CommitDetails>(`${base(host, project)}/commits/${encodeURIComponent(hash!)}`),
    enabled: hash !== null,
    staleTime: Infinity,
  });
}

/** One file's diff in a commit; `from` keeps a rename a rename. */
export function useDiff(
  host: string | null,
  project: string,
  hash: string | null,
  file: string | null,
  from: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: gitKeys.diff(host, project, hash ?? "", file ?? "", from),
    queryFn: () => {
      const params = new URLSearchParams({ path: file! });
      if (from) params.set("from", from);
      return apiFetch<CommitDiff>(`${base(host, project)}/commits/${encodeURIComponent(hash!)}/diff?${params}`);
    },
    enabled: enabled && hash !== null && file !== null,
    staleTime: Infinity,
  });
}

/** A branch's changes against its base; both refs come from the graph, so they are never guessed here. */
export function useBranchChanges(host: string | null, project: string, baseRef: string | null, head: string | null) {
  return useQuery({
    queryKey: gitKeys.compare(host, project, baseRef ?? "", head ?? ""),
    queryFn: () => {
      const params = new URLSearchParams({ base: baseRef!, head: head! });
      return apiFetch<BranchChanges>(`${base(host, project)}/compare?${params}`);
    },
    enabled: baseRef !== null && head !== null,
    staleTime: Infinity,
  });
}

/** One file's diff in a branch's changes; `enabled` gates the lazy per-file sections. */
export function useBranchDiff(
  host: string | null,
  project: string,
  baseRef: string | null,
  head: string | null,
  file: string | null,
  from: string | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: gitKeys.compareDiff(host, project, baseRef ?? "", head ?? "", file ?? "", from),
    queryFn: () => {
      const params = new URLSearchParams({ base: baseRef!, head: head!, path: file! });
      if (from) params.set("from", from);
      return apiFetch<CommitDiff>(`${base(host, project)}/compare/diff?${params}`);
    },
    enabled: enabled && baseRef !== null && head !== null && file !== null,
    staleTime: Infinity,
  });
}

/**
 * react-router's index of the current history entry: 0 for the entry the tab was opened on, kept
 * across replaces (which give an entry a fresh `location.key`, so the key cannot tell the first one).
 */
export function historyIndex(): number {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === "number" ? idx : 0;
}

/**
 * Back that stays in the app: history back when there is an entry of ours to go back to, else
 * (a link opened in a fresh tab) `fallback`, replacing the current entry.
 */
export function useBackOr(): (fallback: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (fallback: string) => {
      if (historyIndex() > 0) void navigate(-1);
      else void navigate(fallback, { replace: true });
    },
    [navigate],
  );
}
