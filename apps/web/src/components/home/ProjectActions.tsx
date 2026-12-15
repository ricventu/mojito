import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, FileText, GitGraph, Loader2, Settings2 } from "lucide-react";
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

const GIT_OPS = [
  { op: "pull", label: "Pull", Icon: ArrowDownToLine },
  { op: "push", label: "Push", Icon: ArrowUpFromLine },
] as const;

/**
 * A project's actions as words in a row: Git graph, Pull, Push and Clean with the worktrees there are
 * to clean; Docs and the other commands behind More. On a phone the words drop their icons: with
 * them the last ran past the edge.
 */
export function ProjectActions({ project, onRun, className, muted = false }: Props & { className?: string; muted?: boolean }) {
  const git = useGitSync(project);
  const { clean, worktrees } = useProjectCommands(project);
  const toClean = worktreeLabel(worktrees);
  const button = cn("shrink-0", muted && "text-muted-foreground");
  return (
    <div role="group" aria-label={`Actions for ${project}`} className={cn("flex items-center gap-1", className)}>
      <Button asChild variant="ghost" size="sm" className={button}>
        <Link to={gitHref(project)}>
          <GitGraph size={14} className="max-sm:hidden" /> Git graph
        </Link>
      </Button>
      {GIT_OPS.map(({ op, label, Icon }) => (
        <Button key={op} variant="ghost" size="sm" className={button} disabled={git.running !== null} onClick={() => git.run(op)}>
          {git.running === op ? <Loader2 size={14} className="animate-spin" /> : <Icon size={14} className="max-sm:hidden" />} {label}
        </Button>
      ))}
      {clean && (
        <Button
          variant="ghost"
          size="sm"
          className={button}
          aria-label={toClean ? `${clean.name}, ${toClean}` : undefined}
          title={toClean ?? undefined}
          onClick={() => onRun(project, clean)}
        >
          <span className="contents max-sm:hidden">
            <CommandIconView icon={clean.icon} size={14} />
          </span>
          {clean.name}
          {toClean && <span className="text-xs font-normal text-muted-foreground tabular-nums">{worktrees}</span>}
        </Button>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className={button}>
            More <ChevronDown size={14} className="text-muted-foreground" />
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
  const { others } = useProjectCommands(project);
  return (
    <>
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

/** The same actions, in the same order, behind one button: for a heading with no room for the words. */
function ActionsMenu({ project, onRun, className }: Props & { className?: string }) {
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
        <DropdownMenuItem asChild>
          <Link to={gitHref(project)}>
            <GitGraph size={16} /> Git graph
          </Link>
        </DropdownMenuItem>
        {GIT_OPS.map(({ op, label, Icon }) => (
          <DropdownMenuItem key={op} disabled={git.running !== null} onSelect={() => git.run(op)}>
            <Icon size={16} /> {label}
          </DropdownMenuItem>
        ))}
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
 * The actions on a project's heading: words where the heading (`@container/heading`) has room for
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
