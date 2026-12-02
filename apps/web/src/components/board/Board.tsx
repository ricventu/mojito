import { useMemo, useState } from "react";
import { Link } from "react-router";
import { TriangleAlert } from "lucide-react";
import type { TicketSummary } from "@mojito/shared";
import { useBoardFilters } from "@/hooks/useBoardFilters";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useQuickDone, useQuickDoneHidden } from "@/hooks/useQuickDone";
import { useSessions } from "@/hooks/useSessions";
import { useTasks } from "@/hooks/useTasks";
import { useTickets } from "@/hooks/useTickets";
import { capsTodo, deskColumns, filterBoard, groupBoard, linearBanner, railRows, sessionQueue } from "@/lib/board";
import { isFiltered, NO_FILTERS } from "@/lib/filters";
import { Button } from "@/components/ui/button";
import { Desk } from "./Desk";
import { FilterBar } from "./FilterBar";
import { ProjectSection } from "./ProjectSection";
import { TaskStrip } from "./TaskStrip";
import { Toolbar } from "./Toolbar";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { TicketSheet } from "@/components/sheets/TicketSheet";

function Banner({ text }: { text: string }) {
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-lg border border-attention/50 bg-attention/10 px-3 py-2 text-sm text-warning"
    >
      <TriangleAlert size={16} className="shrink-0" />
      <span className="min-w-0 break-words">{text}</span>
    </div>
  );
}

/** The home page: toolbar, background tasks, then every project's tickets and loose sessions. */
export function Board() {
  const tickets = useTickets();
  const sessions = useSessions();
  const tasks = useTasks();
  const projects = useProjects();
  // The ticket whose sheet is open; the sheet is mounted from here once it exists.
  const [selectedTicket, setSelectedTicket] = useState<TicketSummary | null>(null);

  const sessionList = useMemo(() => sessions.data ?? [], [sessions.data]);
  // A quick Done takes its ticket off the board at once (its session becomes a loose row, as after Done).
  const doneHidden = useQuickDoneHidden();
  const onDoneTicket = useQuickDone();
  const ticketList = useMemo(
    () => (tickets.data?.tickets ?? []).filter((t) => !doneHidden.has(t.identifier)),
    [tickets.data, doneHidden],
  );
  const [filters, setFilters] = useBoardFilters();
  const peers = usePeers();
  // What the active-sessions filter counts: a ticket running on a peer is active too (RIC-617).
  const liveSessions = useMemo(
    () => [...sessionList, ...(peers.data?.peers ?? []).flatMap((p) => p.sessions)],
    [sessionList, peers.data],
  );
  const sections = useMemo(
    () => filterBoard(groupBoard(projects.data ?? [], ticketList, sessionList), filters, liveSessions),
    [projects.data, ticketList, sessionList, filters, liveSessions],
  );
  // The desk: status columns over the filtered board, the rail over the whole one (a stable map).
  const columns = useMemo(() => deskColumns(sections, filters.statuses), [sections, filters.statuses]);
  const rail = useMemo(() => railRows(projects.data ?? [], ticketList, sessionList), [projects.data, ticketList, sessionList]);
  const queue = useMemo(() => sessionQueue(sections, sessionList, filters), [sections, sessionList, filters]);
  const toggleProject = (project: string) =>
    setFilters({
      ...filters,
      projects: filters.projects.includes(project)
        ? filters.projects.filter((p) => p !== project)
        : [...filters.projects, project].sort(),
    });
  const banner = tickets.data ? linearBanner(tickets.data) : null;
  const loading = tickets.isPending || sessions.isPending || projects.isPending;
  // A failed refetch keeps the last data on screen; only a query that never had any is fatal.
  const queries = [tickets, sessions, projects];
  const failure = queries.find((q) => q.data === undefined && q.error)?.error;
  const refreshError = [...queries, tasks].find((q) => q.data !== undefined && q.error)?.error;
  // Tasks are not the board: a list that never loaded is a banner, not a failed page.
  const tasksError = tasks.data === undefined ? tasks.error : null;
  // The sheet follows the ticket as refetches change it (its status, after a move made there).
  const openTicket = selectedTicket
    ? (tickets.data?.tickets.find((t) => t.identifier === selectedTicket.identifier) ?? selectedTicket)
    : null;

  const onNewTicket = useNewTicket();
  // A section's opens with its project; the toolbar's with none preselected.
  const onNewSession = useNewSession();

  return (
    // A docked sidebar (AppShell) is fixed on the left and pays its own insets; the page starts after it.
    <div className="min-h-dvh overflow-x-clip pb-[var(--sab)] pl-[var(--dock-width)]">
      <Toolbar
        sessions={sessionList}
        onNewTicket={() => onNewTicket()}
        onNewSession={() => onNewSession()}
      >
        <FilterBar filters={filters} setFilters={setFilters} />
      </Toolbar>
      <main className="@container mx-auto flex max-w-[120rem] flex-col gap-4 px-4 pt-3 pr-[max(1rem,var(--sar))] pb-6 pl-[max(1rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] lg:pl-[max(1.5rem,var(--sal))]">
        {banner && <Banner text={banner} />}
        {refreshError && (
          <Banner text={`Refresh failed: ${refreshError instanceof Error ? refreshError.message : "error"}`} />
        )}
        {tasksError && (
          <Banner text={`Background tasks unavailable: ${tasksError instanceof Error ? tasksError.message : "error"}`} />
        )}
        <TaskStrip
          tasks={tasks.data ?? []}
          tickets={ticketList}
          selectedTicket={selectedTicket?.identifier}
          onOpenTicket={setSelectedTicket}
        />
        {failure ? (
          <p className="text-sm text-destructive">{failure instanceof Error ? failure.message : "Loading failed"}</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : sections.length === 0 ? (
          isFiltered(filters) ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">Nothing matches these filters.</p>
              <Button variant="outline" size="sm" onClick={() => setFilters(NO_FILTERS)}>
                Clear filters
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No projects yet.{" "}
              <Link to="/settings" className="underline underline-offset-2 hover:text-foreground">
                Add one in Settings
              </Link>
              .
            </p>
          )
        ) : (
          <>
            {/* Both are rendered and CSS picks one by the column's width: nothing to measure, nothing jumps. */}
            <div className="flex flex-col gap-4 @5xl:hidden">
              {sections.map((section) => (
                <ProjectSection
                  key={section.project ?? "general"}
                  section={section}
                  sessions={sessionList}
                  selectedTicket={selectedTicket?.identifier}
                  onOpenTicket={setSelectedTicket}
                  onDoneTicket={onDoneTicket}
                  onNewTicket={onNewTicket}
                  onNewSession={onNewSession}
                />
              ))}
            </div>
            <Desk
              className="hidden @5xl:grid"
              sections={sections}
              columns={columns}
              rail={rail}
              queue={queue}
              sessions={sessionList}
              tickets={ticketList}
              capTodo={capsTodo(filters)}
              selectedProjects={filters.projects}
              selectedTicket={selectedTicket?.identifier}
              onToggleProject={toggleProject}
              onOpenTicket={setSelectedTicket}
              onDoneTicket={onDoneTicket}
              onNewTicket={onNewTicket}
              onNewSession={onNewSession}
            />
          </>
        )}
      </main>
      {openTicket && <TicketSheet ticket={openTicket} onClose={() => setSelectedTicket(null)} />}
    </div>
  );
}
