import { useState } from "react";
import { Plus } from "lucide-react";
import { Link } from "react-router";
import { effectiveCommands, type Command } from "@mojito/shared";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { statusClass } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/hooks/useSettings";
import type { RailRow } from "@/lib/board";
import { boardClean, menuCommands } from "@/lib/commands";
import { cn } from "@/lib/utils";
import { ProjectMenu } from "./ProjectMenu";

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
 * stable map), a waiting dot and its ⋯ menu, which holds every action (Pull, Push, Clean, the rest).
 * A name toggles the project in the board's filter. Nothing appears on hover: actions that showed
 * over the counts were pressed by mistake on the way to the name.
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
        "flex min-h-9 items-center gap-1 rounded-md pr-0.5 hover:bg-muted",
        selected && "bg-selection hover:bg-selection",
      )}
    >
      {/* The whole row but its menu is the toggle, edge to edge: a 20px name inside a 36px row
          let a click above or below the text, or on the counts, do nothing. */}
      <button
        type="button"
        aria-pressed={selected}
        title={selected ? `Show every project` : `Show only ${project}`}
        onClick={() => onToggle(project)}
        className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-md py-1.5 pl-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {/* The name wraps, never truncates: beside the counts a cut name was all most projects
            showed ("Viessmann - …" twice, told apart by nothing). */}
        <span className={cn("min-w-0 flex-1 text-sm font-medium wrap-break-word", dimmed && "text-muted-foreground")}>{project}</span>
        {row.waiting && (
          <span title={`A session in ${project} needs you`} className="size-2 shrink-0 rounded-full bg-attention">
            <span className="sr-only">, a session needs you</span>
          </span>
        )}
        {/* Three fixed slots in the desk's column order, a muted dot for none: a count reads as
            its column by place, not by tint alone, and the slots line up down the rail. */}
        <span title={summary} className="grid shrink-0 grid-cols-3 gap-1">
          <span className="sr-only">, {summary}</span>
          {COUNTS.map((c) =>
            row[c.key] > 0 ? (
              <span
                key={c.key}
                aria-hidden
                className={cn("min-w-6 rounded-full px-1.5 text-center text-xs leading-5 font-medium tabular-nums", statusClass(c.status))}
              >
                {row[c.key]}
              </span>
            ) : (
              <span key={c.key} aria-hidden className="min-w-6 text-center text-xs leading-5 text-muted-foreground">
                ·
              </span>
            ),
          )}
        </span>
      </button>
      <ProjectMenu
        project={project}
        // Clean first: on the list's header it is a button of its own, here it joins the others.
        commands={clean ? [clean, ...menuCommands(commands, project)] : menuCommands(commands, project)}
        onRun={setRunning}
        onNewTicket={onNewTicket}
        onNewSession={onNewSession}
        sync
        className="text-muted-foreground"
      />
      {running && <RunCommandSheet project={project} command={running} onClose={() => setRunning(null)} />}
    </li>
  );
}
