import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Settings2, Zap } from "lucide-react";
import { Link } from "react-router";
import { effectiveCommands, type Command, type WorktreeCount } from "@mojito/shared";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSettings } from "@/hooks/useSettings";
import { apiFetch } from "@/lib/api";
import { CommandIconView } from "@/lib/commandIcons";
import { menuCommands, worktreeLabel } from "@/lib/commands";
import { worktreeKey } from "@/lib/queryKeys";

/**
 * The picked project's quick commands (RIC-581): Clean first with the worktrees there are to clean,
 * re-read every 30 s (they come and go with sessions, which emit nothing about them). One opens its
 * run sheet (RIC-622), held outside the menu that closes as it opens.
 */
export function CommandsMenu({ project }: { project: string }) {
  const settings = useSettings().data;
  const commands = settings ? menuCommands(effectiveCommands(settings.commands), project) : [];
  const [running, setRunning] = useState<Command | null>(null);
  const worktrees = useQuery({
    queryKey: worktreeKey(project),
    queryFn: () => apiFetch<WorktreeCount>(`/api/projects/${encodeURIComponent(project)}/worktrees`),
    refetchInterval: 30_000,
    // Not a repository, say: no count, and no retrying a question git already answered.
    retry: false,
    enabled: commands.some((c) => c.id === "clean"),
  });
  const toClean = worktreeLabel(worktrees.data?.count);
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="shrink-0">
            <Zap size={14} className="max-sm:hidden" /> Commands <ChevronDown size={14} className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {commands.map((c) => (
            <DropdownMenuItem key={c.id} onSelect={() => setRunning(c)}>
              <CommandIconView icon={c.icon} />
              {c.name}
              {c.id === "clean" && toClean && <span className="ml-auto pl-4 text-xs text-muted-foreground tabular-nums">{toClean}</span>}
            </DropdownMenuItem>
          ))}
          {commands.length > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem asChild>
            <Link to="/settings#commands">
              <Settings2 size={16} /> Manage commands
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {running && <RunCommandSheet project={project} command={running} onClose={() => setRunning(null)} />}
    </>
  );
}
