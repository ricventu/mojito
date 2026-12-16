import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  Ellipsis,
  FileText,
  GitGraph,
  Loader2,
  Plus,
  Settings2,
  SquareTerminal,
} from "lucide-react";
import { Link } from "react-router";
import type { Command } from "@mojito/shared";
import { useNewSession, useNewTicket } from "@/components/AppShell";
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
import { cn } from "@/lib/utils";

interface Props {
  project: string;
  /** Opens the command's run sheet, which the caller holds: a group here may go while it is open. */
  onRun: (project: string, command: Command) => void;
}

/**
 * A project's actions as icons in a row, each named by its tooltip: New ticket and New session on the
 * project, Git graph, Pull and Clean with the worktrees there are to clean. Push, Docs and the other
 * commands are behind More, by name.
 */
export function ProjectActions({ project, onRun, className, muted = false }: Props & { className?: string; muted?: boolean }) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  const git = useGitSync(project);
  const { clean, worktrees } = useProjectCommands(project);
  const toClean = worktreeLabel(worktrees);
  const cleanLabel = clean && (toClean ? `${clean.name}, ${toClean}` : clean.name);
  const icon = { variant: "ghost", size: "icon-sm", className: cn(muted && "text-muted-foreground") } as const;
  return (
    <div role="group" aria-label={`Actions for ${project}`} className={cn("flex items-center gap-1", className)}>
      <Button {...icon} aria-label="New ticket" onClick={() => newTicket(project)}>
        <Plus />
      </Button>
      <Button {...icon} aria-label="New session" onClick={() => newSession(project)}>
        <SquareTerminal />
      </Button>
      <Button {...icon} asChild aria-label="Git graph">
        <Link to={gitHref(project)}>
          <GitGraph />
        </Link>
      </Button>
      <Button {...icon} aria-label="Pull" disabled={git.running !== null} onClick={() => git.run("pull")}>
        {git.running === "pull" ? <Loader2 className="animate-spin" /> : <ArrowDownToLine />}
      </Button>
      {clean && cleanLabel && (
        <Button
          {...icon}
          // With a count beside it the icon needs more than a square.
          size={toClean ? "sm" : "icon-sm"}
          aria-label={cleanLabel}
          title={cleanLabel}
          onClick={() => onRun(project, clean)}
        >
          <CommandIconView icon={clean.icon} size={16} />
          {toClean && <span className="text-xs font-normal text-muted-foreground tabular-nums">{worktrees}</span>}
        </Button>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button {...icon} aria-label="More">
            {/* Push runs from in here: its progress shows on the button that stays. */}
            {git.running === "push" ? <Loader2 className="animate-spin" /> : <Ellipsis />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <MoreItems project={project} onRun={onRun} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** What the row keeps behind More. */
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

/** The same actions, in the same order and by name, behind one button: for a heading with no room for the row. */
function ActionsMenu({ project, onRun, className }: Props & { className?: string }) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  const git = useGitSync(project);
  const { clean, worktrees } = useProjectCommands(project);
  const toClean = worktreeLabel(worktrees);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`Actions for ${project}`} className={cn("text-muted-foreground", className)}>
          {git.running !== null && <Loader2 size={14} className="animate-spin" />} Actions <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem onSelect={() => newTicket(project)}>
          <Plus size={16} /> New ticket
        </DropdownMenuItem>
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

/**
 * The actions on a project's heading: icons where the heading (`@container/heading`) has room for
 * them, else one menu. Both are rendered and CSS picks one.
 */
export function HeadingActions(props: Props) {
  return (
    <>
      <ProjectActions {...props} muted className="hidden @lg/heading:flex" />
      <ActionsMenu {...props} className="@lg/heading:hidden" />
    </>
  );
}
