import { useState } from "react";
import { Ellipsis, FileText, GitGraph, Plus, Settings2, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import { effectiveCommands, type Command } from "@mojito/shared";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { statusClass } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSettings } from "@/hooks/useSettings";
import type { RailRow } from "@/lib/board";
import { CommandIconView } from "@/lib/commandIcons";
import { boardClean, menuCommands } from "@/lib/commands";
import { docsHref } from "@/lib/docs/url";
import { gitHref } from "@/lib/git/url";
import { cn } from "@/lib/utils";
import { CommandButton } from "./CommandButton";
import { GitButtons } from "./GitButtons";

/**
 * A row's actions lie over its counts on a hover, a keyboard focus inside the row, or while its menu
 * is open — on the row's own fill, so the name keeps its line. Transparent at rest but still in the
 * tab order (focus is what shows them). A coarse pointer has no hover: there they sit on a line of
 * their own, always shown.
 */
const ACTIONS = cn(
  "absolute inset-y-0 right-0 flex items-center gap-0.5 rounded-r-md bg-(--row-fill) pr-1 pl-1",
  // A short fade, so a name running under them reads as covered rather than cut.
  "before:absolute before:inset-y-0 before:-left-6 before:w-6 before:bg-linear-to-r before:from-transparent before:to-(--row-fill)",
  "pointer-events-none opacity-0",
  "group-hover/rail-row:pointer-events-auto group-hover/rail-row:opacity-100",
  "group-focus-within/rail-row:pointer-events-auto group-focus-within/rail-row:opacity-100",
  "has-data-[state=open]:pointer-events-auto has-data-[state=open]:opacity-100",
  "pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:w-full pointer-coarse:justify-end pointer-coarse:bg-transparent pointer-coarse:opacity-100",
);

/** In the desk's column order, each in its status pill's tint (`statusClass`). */
const COUNTS = [
  { key: "todo", label: "to do", status: "Todo" },
  { key: "progress", label: "in progress", status: "In Progress" },
  { key: "review", label: "in review", status: "In Review" },
] as const;

interface Props {
  rows: RailRow[];
  /** The board's project filter: the rail's names toggle it. */
  selected: readonly string[];
  onToggle: (project: string) => void;
  onNewTicket: (project: string) => void;
  onNewSession: (project: string) => void;
}

/**
 * The desk's Projects rail: every mapped project once, with its ticket counts (before filters, a
 * stable map), a waiting dot, and the project's actions — Pull, Push and Clean at hand, the rest in
 * its menu. A name toggles the project in the board's filter.
 */
export function ProjectRail({ rows, selected, onToggle, onNewTicket, onNewSession }: Props) {
  return (
    <nav aria-label="Projects" className="flex flex-col gap-1">
      <h2 className="px-2 pb-1 text-sm font-semibold">Projects</h2>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <ProjectRailRow
            key={row.project}
            row={row}
            selected={selected.includes(row.project)}
            dimmed={selected.length > 0 && !selected.includes(row.project)}
            onToggle={onToggle}
            onNewTicket={onNewTicket}
            onNewSession={onNewSession}
          />
        ))}
      </ul>
      <Button asChild variant="ghost" size="sm" className="justify-start self-start text-muted-foreground">
        <Link to="/settings">
          <Plus size={14} /> Add project
        </Link>
      </Button>
    </nav>
  );
}

function ProjectRailRow({
  row,
  selected,
  dimmed,
  onToggle,
  onNewTicket,
  onNewSession,
}: {
  row: RailRow;
  selected: boolean;
  dimmed: boolean;
  onToggle: (project: string) => void;
  onNewTicket: (project: string) => void;
  onNewSession: (project: string) => void;
}) {
  const { project } = row;
  const settings = useSettings().data;
  const commands = settings ? effectiveCommands(settings.commands) : [];
  const clean = boardClean(commands, project);
  // The command whose run sheet is open (RIC-622); held here, outside the menu that closes.
  const [running, setRunning] = useState<Command | null>(null);
  const summary = COUNTS.map((c) => `${row[c.key]} ${c.label}`).join(", ");

  return (
    <li
      className={cn(
        // `--row-fill` is the row's hover fill, which the actions lie on: the accent's selection when filtered.
        "group/rail-row relative flex min-h-9 items-center gap-2 rounded-md px-2 [--row-fill:var(--color-muted)] hover:bg-(--row-fill) pointer-coarse:flex-wrap pointer-coarse:py-1",
        selected && "bg-(--row-fill) [--row-fill:var(--color-selection)]",
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        title={selected ? `Show every project` : `Show only ${project}`}
        onClick={() => onToggle(project)}
        className={cn(
          "min-w-0 flex-1 truncate rounded-sm text-left text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          dimmed && "text-muted-foreground",
        )}
      >
        {project}
      </button>
      {row.waiting && (
        <span role="img" aria-label={`A session in ${project} needs you`} className="size-2 shrink-0 rounded-full bg-attention" />
      )}
      {/* The status pills' own tints, smaller: a count reads as its column without a legend. */}
      <span role="img" aria-label={summary} title={summary} className="flex shrink-0 items-center gap-1">
        {COUNTS.filter((c) => row[c.key] > 0).map((c) => (
          <span
            key={c.key}
            aria-hidden
            className={cn("rounded-full px-1.5 text-xs leading-5 font-medium tabular-nums", statusClass(c.status))}
          >
            {row[c.key]}
          </span>
        ))}
      </span>
      <div className={ACTIONS}>
        <GitButtons project={project} />
        {clean && <CommandButton project={project} command={clean} onRun={setRunning} />}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`More for ${project}`} title="More">
              <Ellipsis size={16} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onNewTicket(project)}>
              <Plus size={16} /> New ticket
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onNewSession(project)}>
              <SquareTerminal size={16} /> New session
            </DropdownMenuItem>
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
            {menuCommands(commands, project).map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => setRunning(c)}>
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
      </div>
      {running && <RunCommandSheet project={project} command={running} onClose={() => setRunning(null)} />}
    </li>
  );
}
