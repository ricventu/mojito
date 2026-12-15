import type { ReactNode } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, FileText, GitGraph, Loader2, Plus } from "lucide-react";
import { Link } from "react-router";
import type { ProjectRow, TicketSummary } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGitSync } from "@/hooks/useGitSync";
import { docsHref } from "@/lib/docs/url";
import { gitHref } from "@/lib/git/url";
import { pickProject, projectLine } from "@/lib/projectLine";
import { cn } from "@/lib/utils";
import { CommandsMenu } from "./CommandsMenu";

interface Props {
  projects: ProjectRow[];
  /** Before any filter: the counts are the whole board's. */
  tickets: TicketSummary[];
  selected: readonly string[];
  onSelect: (projects: string[]) => void;
}

const NAME =
  "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium outline-none hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-10";

function Name({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(NAME, pressed ? "bg-selection hover:bg-selection" : "text-muted-foreground hover:text-foreground")}
    >
      {children}
    </button>
  );
}

/**
 * The projects over the tickets, one line of names: the ones with something open, each with its
 * count, the others behind a menu. A name shows that project alone. With exactly one picked, what
 * can be done to it stands on the line, in words. On a phone the names scroll sideways and the
 * actions take a line of their own.
 */
export function ProjectLine({ projects, tickets, selected, onSelect }: Props) {
  const { open, quiet } = projectLine(projects, tickets, selected);
  const only = selected.length === 1 && projects.some((p) => p.name === selected[0]) ? selected[0] : null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div
        role="group"
        aria-label="Projects"
        className="-mx-2.5 flex min-w-0 gap-1 max-sm:-mx-4 max-sm:flex-[1_0_100%] max-sm:overflow-x-auto max-sm:px-1.5 sm:flex-wrap"
      >
        <Name pressed={selected.length === 0} onClick={() => onSelect([])}>
          All projects
        </Name>
        {open.map(({ project, count }) => (
          <Name key={project} pressed={selected.includes(project)} onClick={() => onSelect(pickProject(selected, project))}>
            {project} <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
          </Name>
        ))}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger className={cn(NAME, "text-muted-foreground hover:text-foreground")}>
            {quiet.length > 0 ? `${quiet.length} with nothing open` : "Add project"}
            <ChevronDown size={14} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-[min(24rem,90vw)]">
            {quiet.map((project) => (
              <DropdownMenuItem key={project} onSelect={() => onSelect([project])}>
                {project}
              </DropdownMenuItem>
            ))}
            {quiet.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem asChild>
              <Link to="/settings">
                <Plus size={16} /> Add project
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {only !== null && <ProjectActions key={only} project={only} />}
    </div>
  );
}

const GIT_OPS = [
  { op: "pull", label: "Pull", Icon: ArrowDownToLine },
  { op: "push", label: "Push", Icon: ArrowUpFromLine },
] as const;

/** The picked project's actions. On a phone they are words alone: with icons the last ran past the edge. */
function ProjectActions({ project }: { project: string }) {
  const git = useGitSync(project);
  return (
    <div
      role="group"
      aria-label={`Actions for ${project}`}
      className="flex min-w-0 items-center gap-1 max-sm:-mx-4 max-sm:flex-[1_0_100%] max-sm:overflow-x-auto max-sm:px-1.5 sm:ml-auto"
    >
      <Button asChild variant="ghost" size="sm" className="shrink-0">
        <Link to={gitHref(project)}>
          <GitGraph size={14} className="max-sm:hidden" /> Git graph
        </Link>
      </Button>
      <Button asChild variant="ghost" size="sm" className="shrink-0">
        <Link to={docsHref(project)}>
          <FileText size={14} className="max-sm:hidden" /> Docs
        </Link>
      </Button>
      {GIT_OPS.map(({ op, label, Icon }) => (
        <Button key={op} variant="ghost" size="sm" className="shrink-0" disabled={git.isPending} onClick={() => git.mutate(op)}>
          {git.isPending && git.variables === op ? <Loader2 size={14} className="animate-spin" /> : <Icon size={14} className="max-sm:hidden" />} {label}
        </Button>
      ))}
      <CommandsMenu project={project} />
    </div>
  );
}
