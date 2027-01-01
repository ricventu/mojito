import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Ellipsis,
  FileText,
  GitGraph,
  Loader2,
  Settings2,
  SquareTerminal,
} from "lucide-react";
import { Link } from "react-router";
import type { Command } from "@mojito/shared";
import { useNewSession } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGitSync } from "@/hooks/useGitSync";
import { useProjectCommands } from "@/hooks/useProjectCommands";
import { CommandIconView } from "@/lib/commandIcons";
import { worktreeLabel } from "@/lib/commands";
import { docsHref } from "@/lib/docs/url";
import { gitHref } from "@/lib/git/url";

interface Props {
  project: string;
  /** Opens the command's run sheet, which the caller holds: a block may go while it is open. */
  onRun: (project: string, command: Command) => void;
}

/** The less used ones, under the rest. */
function MoreItems({ project, onRun }: Props) {
  const git = useGitSync(project);
  const { others } = useProjectCommands(project);
  return (
    <>
      <DropdownMenuItem disabled={git.running !== null} onSelect={() => git.run("push")}>
        <ArrowUpFromLine size={16} /> Push
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link to={docsHref(project)}>
          <FileText size={16} /> Docs
        </Link>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {others.map((c) => (
        <DropdownMenuItem key={c.id} onSelect={() => onRun(project, c)}>
          <CommandIconView icon={c.icon} /> {c.name}
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem asChild>
        <Link to="/settings#commands">
          <Settings2 size={16} /> Manage commands
        </Link>
      </DropdownMenuItem>
    </>
  );
}

/** What can be done to a project, by name. New ticket is a button of its own beside it. */
export function ActionsMenu({ project, onRun }: Props) {
  const newSession = useNewSession();
  const git = useGitSync(project);
  const { clean, worktrees } = useProjectCommands(project);
  const toClean = worktreeLabel(worktrees);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${project}`}>
          {git.running !== null ? <Loader2 className="animate-spin" /> : <Ellipsis />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem onSelect={() => newSession(project)}>
          <SquareTerminal size={16} /> New session
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={gitHref(project)}>
            <GitGraph size={16} /> Git graph
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={git.running !== null} onSelect={() => git.run("pull")}>
          <ArrowDownToLine size={16} /> Pull
        </DropdownMenuItem>
        {clean && (
          <DropdownMenuItem onSelect={() => onRun(project, clean)}>
            <CommandIconView icon={clean.icon} /> {clean.name}
            {toClean && <span className="ml-auto pl-4 text-xs text-muted-foreground tabular-nums">{toClean}</span>}
          </DropdownMenuItem>
        )}
        <MoreItems project={project} onRun={onRun} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
