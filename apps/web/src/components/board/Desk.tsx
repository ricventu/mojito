import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { SessionMeta, TicketSummary } from "@mojito/shared";
import { StatusBadge } from "@/components/StatusBadge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CAPPED_COLUMNS, looseKey, TODO_CAP, type BoardSection, type BoardSession, type DeskColumn, type RailRow } from "@/lib/board";
import { cn } from "@/lib/utils";
import { BoardTicketCard } from "./BoardTicketCard";
import { ProjectRail } from "./ProjectRail";
import { EndedSessions } from "./EndedSessions";
import { LooseSessionRow } from "./LooseSessionRow";
import { ProjectGroupHeading } from "./ProjectGroupHeading";
import { SECTION_HEADING } from "./styles";

const EMPTY: Record<string, string> = {
  Todo: "Nothing to do.",
  "In Progress": "Nothing in progress.",
  "In Review": "Nothing in review.",
};

/** Under the sticky toolbar, whose height (filters, favourites) is published by `Toolbar`. */
const STICKY = "sticky top-[calc(var(--board-toolbar,0px)+0.75rem)] max-h-[calc(100dvh-var(--board-toolbar,0px)-1.5rem)] overflow-y-auto";

interface Props {
  className?: string;
  sections: BoardSection[];
  columns: DeskColumn[];
  rail: RailRow[];
  /** Loose sessions (`deskLoose`): live ones over the columns, ended ones at the foot. */
  loose: { live: BoardSession[]; ended: BoardSession[] };
  sessions: SessionMeta[];
  capTodo: boolean;
  selectedProjects: readonly string[];
  selectedTicket?: string;
  onToggleProject: (project: string) => void;
  onOpenTicket: (ticket: TicketSummary) => void;
  onDoneTicket: (ticket: TicketSummary) => void;
  onNewTicket: (project?: string) => void;
  onNewSession: (project?: string) => void;
}

/**
 * The wide board (from `@5xl` of the board column): the Projects rail, the live sessions without a
 * ticket card over the columns (a ticket's own session is on its card), the status columns with
 * every project's tickets grouped inside, then the Backlog and the ended loose sessions across
 * projects at the foot.
 */
export function Desk({
  className,
  sections,
  columns,
  rail,
  loose,
  sessions,
  capTodo,
  selectedProjects,
  selectedTicket,
  onToggleProject,
  onOpenTicket,
  onDoneTicket,
  onNewTicket,
  onNewSession,
}: Props) {
  // Todo groups opened past the cap, by project; kept while the board is on screen.
  const [uncapped, setUncapped] = useState<ReadonlySet<string>>(new Set());
  const backlog = sections.filter((s): s is BoardSection & { project: string } => s.project !== null && s.backlog.length > 0);
  const backlogCount = backlog.reduce((n, s) => n + s.backlog.length, 0);
  const backlogOpen = backlog.some((s) => s.backlogOpen);
  const card = (ticket: TicketSummary, showStatus: boolean) => (
    <BoardTicketCard
      key={ticket.identifier}
      ticket={ticket}
      sessions={sessions}
      selected={ticket.identifier === selectedTicket}
      showStatus={showStatus}
      onOpen={onOpenTicket}
      onDone={onDoneTicket}
    />
  );

  return (
    // Two columns: the rail, and one flex column for the rest — a grid row per part left a 32px
    // gap above the columns whenever the sessions strip was empty.
    <div className={cn("grid-cols-[16rem_minmax(0,1fr)] items-start gap-x-6", className)}>
      <div className={cn("-ml-2", STICKY)}>
        <ProjectRail
          rows={rail}
          selected={selectedProjects}
          onToggle={onToggleProject}
          onNewTicket={onNewTicket}
          onNewSession={onNewSession}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-8">
      {loose.live.length > 0 && (
        <section aria-labelledby="desk-sessions" className="flex flex-col gap-2">
          <h2 id="desk-sessions" className={SECTION_HEADING}>
            Sessions <span className="font-normal text-muted-foreground tabular-nums">{loose.live.length}</span>
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-2">
            {loose.live.map((s) => (
              <LooseSessionRow key={looseKey(s)} session={s} compact showProject />
            ))}
          </ul>
        </section>
      )}

      {/* An empty column keeps its place (the columns read as one workflow) at half the width. */}
      <div
        className="grid items-start gap-3"
        style={{ gridTemplateColumns: columns.map((c) => (c.count > 0 ? "minmax(0,1fr)" : "minmax(0,0.5fr)")).join(" ") }}
      >
        {columns.map((column) => (
          <section
            key={column.status}
            aria-label={column.status}
            className="flex min-w-0 flex-col gap-3 rounded-lg bg-muted/40 p-2"
          >
            <h2 className="flex items-center gap-2 px-1 pt-0.5">
              <StatusBadge status={column.status} />
              <span className="text-xs text-muted-foreground tabular-nums">{column.count}</span>
            </h2>
            {column.groups.length === 0 && (
              <p className="px-1 pb-1 text-xs text-muted-foreground">{EMPTY[column.status] ?? "Nothing here."}</p>
            )}
            {column.groups.length > 0 && (
              <div className="flex flex-col gap-6">
                {column.groups.map((group) => {
                  const capped = capTodo && CAPPED_COLUMNS.has(column.status) && !uncapped.has(`${column.status}/${group.project}`);
                  const shown = capped ? group.tickets.slice(0, TODO_CAP) : group.tickets;
                  const more = group.tickets.length - shown.length;
                  return (
                    <section key={group.project} aria-label={`${column.status} in ${group.project}`} className="flex flex-col gap-2">
                      <ProjectGroupHeading project={group.project} count={group.tickets.length} />
                      {/* "Other" gathers several statuses: there the badge still says which. */}
                      <ul className="flex flex-col gap-2">{shown.map((t) => card(t, column.status === "Other"))}</ul>
                      {more > 0 && (
                        <button
                          type="button"
                          onClick={() => setUncapped((prev) => new Set(prev).add(`${column.status}/${group.project}`))}
                          className="self-start rounded-sm px-3 text-xs font-medium text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          Show {more} more
                        </button>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>

      {backlogCount > 0 && (
        <Collapsible key={String(backlogOpen)} defaultOpen={backlogOpen} className="group/backlog">
          <CollapsibleTrigger className="flex items-center gap-1 rounded-sm py-1 text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <ChevronRight size={16} className="transition-transform group-data-[state=open]/backlog:rotate-90" />
            Backlog <span className="font-normal text-muted-foreground tabular-nums">{backlogCount}</span>
          </CollapsibleTrigger>
          <CollapsibleContent className="flex flex-col gap-6 pt-3">
            {backlog.map((s) => (
              <section key={s.project} aria-label={`Backlog in ${s.project}`} className="flex flex-col gap-2">
                <ProjectGroupHeading project={s.project} count={s.backlog.length} />
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-2">
                  {s.backlog.map((t) => card(t, false))}
                </ul>
              </section>
            ))}
          </CollapsibleContent>
        </Collapsible>
      )}

      {loose.ended.length > 0 && (
        <div className="max-w-xl">
          <EndedSessions ended={loose.ended} label="Ended sessions" compact groupByProject />
        </div>
      )}
      </div>
    </div>
  );
}
