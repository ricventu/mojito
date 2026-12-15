import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import type { Command, ProjectRow, SessionMeta, TaskRecord, TicketSummary } from "@mojito/shared";
import { BoardTicketCard } from "@/components/board/BoardTicketCard";
import { FilterBar } from "@/components/board/FilterBar";
import { ProjectGroupHeading } from "@/components/board/ProjectGroupHeading";
import { TaskStrip } from "@/components/board/TaskStrip";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CAPPED_COLUMNS, capsTodo, deskColumns, filterBoard, groupBoard, listColumns } from "@/lib/board";
import { isFiltered, NO_FILTERS, type BoardFilters } from "@/lib/filters";
import { LoadError } from "./notices";
import { HeadingActions } from "./ProjectActions";
import { ProjectLine } from "./ProjectLine";
import { TicketGroup } from "./TicketGroup";

const EMPTY: Record<string, string> = {
  Todo: "Nothing to do.",
  "In Progress": "Nothing in progress.",
  "In Review": "Nothing in review.",
};

interface Props {
  projects: ProjectRow[];
  tickets: TicketSummary[];
  tasks: TaskRecord[];
  /** This instance's: a card's session. */
  sessions: SessionMeta[];
  /** Peers' too: what the Active filter counts. */
  liveSessions: SessionMeta[];
  loading: boolean;
  /** Set when the tickets or the projects never loaded. */
  error: unknown;
  onRetry: () => void;
  filters: BoardFilters;
  setFilters: (next: BoardFilters) => void;
  selectedTicket?: string;
  onOpenTicket: (ticket: TicketSummary) => void;
  onDoneTicket: (ticket: TicketSummary) => void;
}

/**
 * Home's second part: the open tickets of every project, or of the ones picked. Wide, a column per
 * status; narrower, the same statuses one under the other, what is closest to done first. The Backlog waits
 * closed at the foot. Filters, favourites and search act here only.
 */
export function Tickets({
  projects,
  tickets,
  tasks,
  sessions,
  liveSessions,
  loading,
  error,
  onRetry,
  filters,
  setFilters,
  selectedTicket,
  onOpenTicket,
  onDoneTicket,
}: Props) {
  const sections = useMemo(
    () => filterBoard(groupBoard(projects, tickets), filters, liveSessions),
    [projects, tickets, filters, liveSessions],
  );
  const columns = useMemo(() => deskColumns(sections, filters.statuses), [sections, filters.statuses]);
  const count = columns.reduce((n, c) => n + c.count, 0);
  const ready = !loading && !error;
  // With one project picked its name is lit above: repeating it over every group says nothing.
  const heading = filters.projects.length !== 1;
  const capTodo = capsTodo(filters);
  // Held here, not by the group it was opened from: a poll moving the group's last ticket would close it.
  const [running, setRunning] = useState<{ project: string; command: Command } | null>(null);
  const run = (project: string, command: Command) => setRunning({ project, command });
  const actions = (project: string) => <HeadingActions project={project} onRun={run} />;
  const card = (showStatus: boolean) => (ticket: TicketSummary) => (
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
  const status = (column: (typeof columns)[number]) => (
    <section key={column.status} aria-label={column.status} className="flex min-w-0 flex-col gap-3">
      <h3 className="flex items-center gap-2 border-b pb-2">
        <StatusBadge status={column.status} />
        <span className="text-xs text-muted-foreground tabular-nums">{column.count}</span>
      </h3>
      {column.groups.length === 0 ? (
        <p className="text-xs text-muted-foreground">{EMPTY[column.status] ?? "Nothing here."}</p>
      ) : (
        <div className="flex flex-col gap-6">
          {column.groups.map((g) => (
            <TicketGroup
              key={g.project}
              project={g.project}
              label={`${column.status} in ${g.project}`}
              tickets={g.tickets}
              capped={capTodo && CAPPED_COLUMNS.has(column.status)}
              heading={heading}
              actions={actions(g.project)}
              // "Other" gathers several statuses: there the card still says which.
              card={card(column.status === "Other")}
            />
          ))}
        </div>
      )}
    </section>
  );

  return (
    <section aria-labelledby="home-tickets" className="flex flex-col gap-3">
      <div className="@container/toolbar">
        <div className="flex items-center gap-2">
          <h2 id="home-tickets" className="shrink-0 pr-1 text-base font-semibold">
            Tickets {ready && count > 0 && <span className="font-normal text-muted-foreground tabular-nums">{count}</span>}
          </h2>
          <FilterBar filters={filters} setFilters={setFilters} />
        </div>
      </div>
      <TaskStrip tasks={tasks} tickets={tickets} selectedTicket={selectedTicket} onOpenTicket={onOpenTicket} />
      {error ? (
        <LoadError what="The tickets" error={error} onRetry={onRetry} />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No projects yet.{" "}
          <Link to="/settings" className="underline underline-offset-2 hover:text-foreground">
            Add one in Settings
          </Link>
          .
        </p>
      ) : (
        <>
          <ProjectLine
            projects={projects}
            tickets={tickets}
            selected={filters.projects}
            onSelect={(picked) => setFilters({ ...filters, projects: picked })}
            onRun={run}
          />
          {sections.length === 0 && isFiltered(filters) ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">Nothing matches these filters.</p>
              <Button variant="outline" size="sm" onClick={() => setFilters(NO_FILTERS)}>
                Clear filters
              </Button>
            </div>
          ) : count === 0 ? (
            // No columns at all is a Backlog-only filter: what it asks for is below.
            columns.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {filters.projects.length === 1 ? `No active tickets in ${filters.projects[0]}.` : "No active tickets."}
              </p>
            )
          ) : (
            <>
              {/* Both are rendered and CSS picks one by the column's width: nothing to measure, nothing jumps. */}
              <div className="flex flex-col gap-8 @5xl:hidden">{listColumns(columns).map(status)}</div>
              {/* An empty column keeps its place (the columns read as one workflow) at half the width. */}
              <div
                className="hidden items-start gap-4 @5xl:grid"
                style={{ gridTemplateColumns: columns.map((c) => (c.count > 0 ? "minmax(0,1fr)" : "minmax(0,0.5fr)")).join(" ") }}
              >
                {columns.map(status)}
              </div>
            </>
          )}
          <Backlog sections={sections} heading={heading} actions={actions} card={card(false)} />
        </>
      )}
      {running && <RunCommandSheet {...running} onClose={() => setRunning(null)} />}
    </section>
  );
}

function Backlog({
  sections,
  heading,
  actions,
  card,
}: {
  sections: ReturnType<typeof groupBoard>;
  heading: boolean;
  actions: (project: string) => ReactNode;
  card: (ticket: TicketSummary) => ReactNode;
}) {
  const own = sections.filter((s) => s.backlog.length > 0);
  if (own.length === 0) return null;
  const open = own.some((s) => s.backlogOpen);
  const count = own.reduce((n, s) => n + s.backlog.length, 0);
  return (
    <Collapsible key={String(open)} defaultOpen={open} className="group/backlog">
      <CollapsibleTrigger className="flex min-h-8 items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-10">
        <ChevronRight size={16} className="shrink-0 transition-transform group-data-[state=open]/backlog:rotate-90 motion-reduce:transition-none" />
        {count} in the backlog
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-6 pt-2">
        {own.map((s) => (
          <section key={s.project} aria-label={`Backlog in ${s.project}`} className="flex flex-col gap-2">
            {heading && <ProjectGroupHeading project={s.project} count={s.backlog.length} actions={actions(s.project)} />}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-2">{s.backlog.map(card)}</ul>
          </section>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
