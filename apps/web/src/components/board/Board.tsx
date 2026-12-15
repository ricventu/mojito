import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { ChevronRight, RotateCcw, TriangleAlert } from "lucide-react";
import type { TicketSummary } from "@mojito/shared";
import { useBoardFilters } from "@/hooks/useBoardFilters";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useQuickDone, useQuickDoneHidden } from "@/hooks/useQuickDone";
import { useRemovingSessions } from "@/hooks/useRemoveSession";
import { useSessions } from "@/hooks/useSessions";
import { useTasks } from "@/hooks/useTasks";
import { useTickets } from "@/hooks/useTickets";
import {
  capsTodo,
  deskColumns,
  filterBoard,
  groupBoard,
  linearBanner,
  railRows,
  refreshBanner,
  splitQuiet,
} from "@/lib/board";
import { isFiltered, NO_FILTERS } from "@/lib/filters";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Desk } from "./Desk";
import { SessionList } from "@/components/home/SessionList";
import { endedLoose, liveEverywhere } from "@/lib/homeSessions";
import { FilterBar } from "./FilterBar";
import { ProjectSection } from "./ProjectSection";
import { TaskStrip } from "./TaskStrip";
import { PHONE_ACTIONS_SPACE, Toolbar } from "./Toolbar";
import { useNewSession, useNewTicket, usePendingTicket } from "@/components/AppShell";
import { TicketSheet } from "@/components/sheets/TicketSheet";
import { cn } from "@/lib/utils";

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Something is behind or missing. A neutral box with the warning tone on its icon only: amber
 * fills are a waiting session's, and a banner wearing them competed with one.
 */
function Banner({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
      <TriangleAlert size={16} className="shrink-0 text-warning" />
      <span className="min-w-0 flex-1 break-words">{text}</span>
      {onRetry && (
        <Button variant="outline" size="xs" onClick={onRetry}>
          <RotateCcw size={12} /> Retry
        </Button>
      )}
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

  // A Remove waiting out its Undo takes the row off at once.
  const removing = useRemovingSessions();
  const sessionList = useMemo(() => (sessions.data ?? []).filter((s) => !removing.has(s.id)), [sessions.data, removing]);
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
    () => filterBoard(groupBoard(projects.data ?? [], ticketList), filters, liveSessions),
    [projects.data, ticketList, filters, liveSessions],
  );
  // The desk: status columns over the filtered board, the rail over the whole one (a stable map).
  const columns = useMemo(() => deskColumns(sections, filters.statuses), [sections, filters.statuses]);
  // Its waiting dot counts peers' sessions too, as the waiting pill does.
  const rail = useMemo(() => railRows(projects.data ?? [], ticketList, liveSessions), [projects.data, ticketList, liveSessions]);
  // Sessions are never filtered: they are what is going on, whatever the tickets are narrowed to.
  const peerList = useMemo(() => peers.data?.peers ?? [], [peers.data]);
  const running = useMemo(() => liveEverywhere(sessionList, peerList), [sessionList, peerList]);
  // Not before the tickets have answered: until then every ended ticket session looks cardless.
  const placed = !tickets.isPending && !projects.isPending;
  const ended = useMemo(
    () => (placed ? endedLoose(sessionList, ticketList, projects.data ?? []) : []),
    [placed, sessionList, ticketList, projects.data],
  );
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
  const failed = queries.find((q) => q.data === undefined && q.error);
  const stale = [...queries, tasks].find((q) => q.data !== undefined && q.error);
  // Tasks are not the board: a list that never loaded is a banner, not a failed page.
  const tasksError = tasks.data === undefined ? tasks.error : null;
  const retry = () => {
    for (const q of [...queries, tasks]) if (q.error) void q.refetch();
  };
  // The sheet follows the ticket as refetches change it (its status, after a move made there).
  const openTicket = selectedTicket
    ? (tickets.data?.tickets.find((t) => t.identifier === selectedTicket.identifier) ?? selectedTicket)
    : null;

  // A ticket picked in the palette (Cmd-K): opened here once the board's tickets are in.
  const { pendingTicket, takeTicket } = usePendingTicket();
  useEffect(() => {
    if (!pendingTicket || !tickets.data) return;
    const found = tickets.data.tickets.find((t) => t.identifier === pendingTicket);
    if (found) setSelectedTicket(found);
    takeTicket();
  }, [pendingTicket, tickets.data, takeTicket]);

  const onNewTicket = useNewTicket();
  // A section's opens with its project; the toolbar's with none preselected.
  const onNewSession = useNewSession();
  // The phone's list: the projects with nothing open fold into one line at its foot.
  const { busy, quiet } = splitQuiet(sections);

  return (
    // A docked sidebar (AppShell) is fixed on the left and pays its own insets; the page starts after it.
    <div className={cn("min-h-dvh overflow-x-clip pb-[var(--sab)] pl-[var(--dock-width)]", PHONE_ACTIONS_SPACE)}>
      <Toolbar onNewTicket={() => onNewTicket()} onNewSession={() => onNewSession()}>
        <FilterBar filters={filters} setFilters={setFilters} />
      </Toolbar>
      <main className="@container mx-auto flex max-w-[120rem] flex-col gap-4 px-4 pt-3 pr-[max(1rem,var(--sar))] pb-6 pl-[max(1rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] lg:pl-[max(1.5rem,var(--sal))]">
        {banner && <Banner text={banner} />}
        {stale?.error && <Banner text={refreshBanner(errorText(stale.error, "error"), stale.dataUpdatedAt)} onRetry={retry} />}
        {tasksError && <Banner text={`Background tasks unavailable: ${errorText(tasksError, "error")}.`} onRetry={retry} />}
        {sessions.data && <SessionList sessions={running} ended={ended} tickets={ticketList} peers={peerList} />}
        <TaskStrip
          tasks={tasks.data ?? []}
          tickets={ticketList}
          selectedTicket={selectedTicket?.identifier}
          onOpenTicket={setSelectedTicket}
        />
        {failed ? (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p className="text-sm">
              The board could not load: <span className="text-danger">{errorText(failed.error, "unknown error")}</span>.
            </p>
            <p className="text-sm text-muted-foreground">Sessions keep running; nothing is lost. Check that Mojito is up, then retry.</p>
            <Button variant="outline" size="sm" onClick={retry}>
              <RotateCcw size={14} /> Retry
            </Button>
          </div>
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
            <div className="flex flex-col gap-6 @5xl:hidden">
              {busy.map((section) => (
                <ProjectSection
                  key={section.project ?? "general"}
                  section={section}
                  sessions={sessionList}
                  capTodo={capsTodo(filters)}
                  selectedTicket={selectedTicket?.identifier}
                  onOpenTicket={setSelectedTicket}
                  onDoneTicket={onDoneTicket}
                  onNewTicket={onNewTicket}
                  onNewSession={onNewSession}
                />
              ))}
              {/* An empty project keeps its header (where its first ticket starts), one tap away. */}
              {quiet.length > 0 && (
                // Open when there is nothing else: a new project's header must not hide behind a fold.
                <Collapsible key={String(busy.length === 0)} defaultOpen={busy.length === 0} className="group/quiet">
                  <CollapsibleTrigger className="flex w-full items-center gap-1 py-1 text-left text-xs font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <ChevronRight size={14} className="shrink-0 transition-transform group-data-[state=open]/quiet:rotate-90" />
                    <span className="min-w-0 truncate">Nothing open: {quiet.map((s) => s.project).join(", ")}</span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="flex flex-col gap-4 pt-2">
                    {quiet.map((section) => (
                      <ProjectSection
                        key={section.project ?? "general"}
                        section={section}
                        sessions={sessionList}
                        capTodo={false}
                        onOpenTicket={setSelectedTicket}
                        onDoneTicket={onDoneTicket}
                        onNewTicket={onNewTicket}
                        onNewSession={onNewSession}
                      />
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
            <Desk
              className="hidden @5xl:grid"
              sections={sections}
              columns={columns}
              rail={rail}
              sessions={sessionList}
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
