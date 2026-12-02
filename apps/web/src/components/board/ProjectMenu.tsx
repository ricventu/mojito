import { Ellipsis, FileText, GitGraph, Loader2, Plus, Settings2, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import type { Command } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGitSync } from "@/hooks/useGitSync";
import { CommandIconView } from "@/lib/commandIcons";
import { docsHref } from "@/lib/docs/url";
import { gitHref } from "@/lib/git/url";
import { GIT_OPS } from "./GitButtons";

interface Props {
  project: string;
  /** The commands without a button of their own (`menuCommands`); one opens its run sheet. */
  commands: Command[];
  onRun: (command: Command) => void;
  onNewSession: (project: string) => void;
  /** Absent where + New ticket is a button of its own (the list's header). */
  onNewTicket?: (project: string) => void;
  /** Pull and Push as items: the list's header has no buttons for them, the rail has. */
  sync?: boolean;
}

/**
 * A project's ⋯ menu, the same on the list's header and the desk's rail: everything that is not
 * at hand there — a new session (and ticket), Pull and Push, Git graph, Docs, the commands.
 */
export function ProjectMenu({ project, commands, onRun, onNewSession, onNewTicket, sync = false }: Props) {
  // Held here, not in the content: the menu closes on select while the operation runs.
  const git = useGitSync(project);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`More for ${project}`} title="More">
          {git.isPending ? <Loader2 size={16} className="animate-spin" /> : <Ellipsis size={16} />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onNewTicket && (
          <DropdownMenuItem onSelect={() => onNewTicket(project)}>
            <Plus size={16} /> New ticket
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => onNewSession(project)}>
          <SquareTerminal size={16} /> New session
        </DropdownMenuItem>
        {sync && (
          <>
            <DropdownMenuSeparator />
            {GIT_OPS.map(({ op, label, Icon }) => (
              <DropdownMenuItem key={op} disabled={git.isPending} onSelect={() => git.mutate(op)}>
                <Icon size={16} /> {label}
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={gitHref(project)}>
            <GitGraph size={16} /> Git graph
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={docsHref(project)}>
            <FileText size={16} /> Docs
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {commands.map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => onRun(c)}>
            <CommandIconView icon={c.icon} />
            {c.name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem asChild>
          <Link to="/settings#commands">
            <Settings2 size={16} /> Manage commands
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
