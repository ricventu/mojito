import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { Command, PeerSnapshot, ProjectRow, SessionMeta, TaskRecord, TicketSummary } from "@mojito/shared";
import { BoardTicketCard } from "@/components/board/BoardTicketCard";
import { FilterBar } from "@/components/board/FilterBar";
import { TaskStrip } from "@/components/board/TaskStrip";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { Button } from "@/components/ui/button";
import { useFolds } from "@/hooks/useFolds";
import { capsTodo, type BoardSession } from "@/lib/board";
import { isFiltered, narrowsTickets, NO_FILTERS, type BoardFilters } from "@/lib/filters";
import { homeBlocks } from "@/lib/homeBlocks";
import { ticketTitle } from "@/lib/homeSessions";
import { pickProject } from "@/lib/projectLine";
import { LoadError } from "./notices";
import { ProjectBlock } from "./ProjectBlock";
import { ProjectLine } from "./ProjectLine";

interface Props {
  projects: ProjectRow[];
  tickets: TicketSummary[];
  tasks: TaskRecord[];
  /** This instance's: a card's session. */
  sessions: SessionMeta[];
  /** Every live one, peers' too (`liveEverywhere`). */
  live: BoardSession[];
  /** The ended ones, peers' too (`endedLoose`). */
  ended: BoardSession[];
  self: string;
  peers: PeerSnapshot[];
  loading: boolean;
  /** Set when the projects never loaded: there are no blocks then. */
  projectsError: unknown;
  /** Set when the tickets never loaded: the blocks still have their sessions. */
  ticketsError: unknown;
  onRetry: () => void;
  filters: BoardFilters;
  setFilters: (next: BoardFilters) => void;
  selectedTicket?: string;
  onOpenTicket: (ticket: TicketSummary) => void;
  onDoneTicket: (ticket: TicketSummary) => void;
}

/**
 * Home beside the active sessions: every project, one under the other, each with all that is its
 * own (`ProjectBlock`). Search, filters and favourites narrow the tickets and the projects that have
 * any; a project's name, on the line or on its heading, shows it alone.
 */
export function Projects({
  projects,
  tickets,
  tasks,
  sessions,
  live,
  ended,
  self,
  peers,
  loading,
  projectsError,
  ticketsError,
  onRetry,
  filters,
  setFilters,
  selectedTicket,
  onOpenTicket,
  onDoneTicket,
}: Props) {
  const blocks = useMemo(
    () => homeBlocks({ projects, tickets: ticketsError ? null : tickets, live, ended, filters, self, peers }),
    [projects, tickets, ticketsError, live, ended, filters, self, peers],
  );
  const folds = useFolds(filters);
  const alone = filters.projects.length === 1;
  const capped = capsTodo(filters);
  const saysNothingOpen = alone && !ticketsError && !narrowsTickets(filters);
  // Held here, not by the block it was opened from: a poll moving the project's last ticket would close it.
  const [running, setRunning] = useState<{ project: string; command: Command } | null>(null);
  const pick = (picked: string[]) => setFilters({ ...filters, projects: picked });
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

  return (
    <section aria-labelledby="home-projects" className="flex flex-col gap-3">
      <div className="@container/toolbar">
        <div className="flex items-center gap-2">
          <h2 id="home-projects" className="shrink-0 pr-1 text-base font-semibold">
            Projects
          </h2>
          <FilterBar filters={filters} setFilters={setFilters} />
        </div>
      </div>
      <TaskStrip tasks={tasks} tickets={tickets} selectedTicket={selectedTicket} onOpenTicket={onOpenTicket} />
      {projectsError ? (
        <LoadError what="The projects" error={projectsError} onRetry={onRetry} />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          {projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No projects yet.{" "}
              <Link to="/settings" className="underline underline-offset-2 hover:text-foreground">
                Add one in Settings
              </Link>
              .
            </p>
          ) : (
            <ProjectLine projects={projects} tickets={ticketsError ? null : tickets} selected={filters.projects} onSelect={pick} />
          )}
          {ticketsError ? <LoadError what="The tickets" error={ticketsError} onRetry={onRetry} /> : null}
          {blocks.length === 0 && isFiltered(filters) && !ticketsError && (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">Nothing matches these filters.</p>
              <Button variant="outline" size="sm" onClick={() => setFilters(NO_FILTERS)}>
                Clear filters
              </Button>
            </div>
          )}
          {/* No gap: a block with something under its heading pays its own foot, one without is an even line. */}
          <div className="flex flex-col">
            {blocks.map((block) => (
              <ProjectBlock
                key={block.project ?? ""}
                block={block}
                alone={alone}
                capped={capped}
                saysNothingOpen={saysNothingOpen}
                folded={folds.folded(block.project)}
                title={(s) => ticketTitle(s, tickets, peers)}
                self={peers.length > 0 ? self : null}
                onToggleFold={() => folds.toggle(block.project)}
                onPick={() => block.project !== null && pick(pickProject(filters.projects, block.project))}
                onRun={(project, command) => setRunning({ project, command })}
                card={card}
              />
            ))}
          </div>
        </>
      )}
      {running && <RunCommandSheet {...running} onClose={() => setRunning(null)} />}
    </section>
  );
}
