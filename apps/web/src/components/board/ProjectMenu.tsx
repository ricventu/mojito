import { ArrowDownToLine, ArrowUpFromLine, Ellipsis, FileText, GitGraph, Loader2, Plus, Settings2, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import type { Command } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGitSync } from "@/hooks/useGitSync";
import { CommandIconView } from "@/lib/commandIcons";
import { docsHref } from "@/lib/docs/url";
import { gitHref } from "@/lib/git/url";
import { cn } from "@/lib/utils";

const GIT_OPS = [
  { op: "pull", label: "Pull", Icon: ArrowDownToLine },
  { op: "push", label: "Push", Icon: ArrowUpFromLine },
] as const;

interface Props {
  project: string;
  /** The commands without a button of their own (`menuCommands`); one opens its run sheet. */
  commands: Command[];
  onRun: (command: Command) => void;
  onNewSession: (project: string) => void;
  /** Absent where + New ticket is a button of its own (the list's header). */
  onNewTicket?: (project: string) => void;
  /** Pull and Push as items (the list's header and the rail have no buttons for them). */
  sync?: boolean;
  className?: string;
}

/**
 * A project's ⋯ menu, the same on the list's header and the desk's rail: everything that is not
 * at hand there — a new session (and ticket), the commands, Git graph and Docs, then Pull and
 * Push, the writes, in a group of their own at the foot.
 */
export function ProjectMenu({ project, commands, onRun, onNewSession, onNewTicket, sync = false, className }: Props) {
  // Held here, not in the content: the menu closes on select while the operation runs.
  const git = useGitSync(project);
  return (
    // Not modal: a click elsewhere (another project's name, a card) both closes it and does what
    // it was for, instead of being swallowed by the close.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`More for ${project}`} title="More" className={cn("shrink-0", className)}>
          {git.isPending ? <Loader2 size={16} className="animate-spin" /> : <Ellipsis size={16} />}
        </Button>
      </DropdownMenuTrigger>
      {/* Named groups, in the order of use: start something, run a command, look, and last, set
          apart, the two that write to the repository. */}
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{project}</DropdownMenuLabel>
        {onNewTicket && (
          <DropdownMenuItem onSelect={() => onNewTicket(project)}>
            <Plus size={16} /> New ticket
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => onNewSession(project)}>
          <SquareTerminal size={16} /> New session
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Commands</DropdownMenuLabel>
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
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">View</DropdownMenuLabel>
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
        </DropdownMenuGroup>
        {sync && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Repository</DropdownMenuLabel>
              {GIT_OPS.map(({ op, label, Icon }) => (
                <DropdownMenuItem key={op} disabled={git.isPending} onSelect={() => git.mutate(op)}>
                  <Icon size={16} /> {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
