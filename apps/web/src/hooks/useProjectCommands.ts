import { useQuery } from "@tanstack/react-query";
import { effectiveCommands, type Command, type WorktreeCount } from "@mojito/shared";
import { useSettings } from "@/hooks/useSettings";
import { apiFetch } from "@/lib/api";
import { splitCommands } from "@/lib/commands";
import { worktreeKey } from "@/lib/queryKeys";

/**
 * A project's quick commands (RIC-581): Clean apart, with how many linked worktrees there are to
 * clean, re-read every 30 s (they come and go with sessions, which emit nothing about them).
 */
export function useProjectCommands(project: string): { clean: Command | null; others: Command[]; worktrees: number | undefined } {
  const settings = useSettings().data;
  const { clean, others } = splitCommands(settings ? effectiveCommands(settings.commands) : [], project);
  const count = useQuery({
    queryKey: worktreeKey(project),
    queryFn: () => apiFetch<WorktreeCount>(`/api/projects/${encodeURIComponent(project)}/worktrees`),
    refetchInterval: 30_000,
    // Not a repository, say: no count, and no retrying a question git already answered.
    retry: false,
    enabled: clean !== null,
  });
  return { clean, others, worktrees: count.data?.count };
}
