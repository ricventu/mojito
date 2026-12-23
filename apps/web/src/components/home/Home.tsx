import { useEffect, useMemo, useState } from "react";
import type { TicketSummary } from "@mojito/shared";
import { useNewSession, useNewTicket, usePendingTicket } from "@/components/AppShell";
import { TicketSheet } from "@/components/sheets/TicketSheet";
import { TopBar } from "@/components/TopBar";
import { useBoardFilters } from "@/hooks/useBoardFilters";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useQuickDone, useQuickDoneHidden } from "@/hooks/useQuickDone";
import { useRemovingSessions } from "@/hooks/useRemoveSession";
import { useSessions } from "@/hooks/useSessions";
import { useTasks } from "@/hooks/useTasks";
import { useTickets } from "@/hooks/useTickets";
import { linearBanner, looseKey, refreshBanner } from "@/lib/board";
import { endedLoose, liveEverywhere } from "@/lib/homeSessions";
import { cn } from "@/lib/utils";
import { EndedSessions } from "./EndedSessions";
import { Banner, errorText } from "./notices";
import { PHONE_ACTIONS_SPACE, PhoneActions } from "./PhoneActions";
import { SessionList } from "./SessionList";
import { Tickets } from "./Tickets";

/** What stands beside the sessions column: centred in the space it leaves, no wider than one reads across. */
const COLUMN = "mx-auto w-full max-w-[120rem]";

/**
 * The home page: every live session (a fixed column on the desktop), then the active tickets. The two load and fail apart: a
 * Linear that does not answer must not hide an agent waiting for a reply.
 */
export function Home() {
  const tickets = useTickets();
  const sessions = useSessions();
  const tasks = useTasks();
  const projects = useProjects();
  const peers = usePeers();
  const [filters, setFilters] = useBoardFilters();
  // The ticket whose sheet is open; the sheet is mounted from here once it exists.
  const [selectedTicket, setSelectedTicket] = useState<TicketSummary | null>(null);

  // A Remove waiting out its Undo takes the row off at once.
  const removing = useRemovingSessions();
  const sessionList = useMemo(() => (sessions.data ?? []).filter((s) => !removing.has(looseKey(s))), [sessions.data, removing]);
  // A quick Done takes its ticket off at once.
  const doneHidden = useQuickDoneHidden();
  const onDoneTicket = useQuickDone();
  const ticketList = useMemo(
    () => (tickets.data?.tickets ?? []).filter((t) => !doneHidden.has(t.identifier)),
    [tickets.data, doneHidden],
  );
  const projectList = useMemo(() => projects.data ?? [], [projects.data]);
  const peerList = useMemo(() => peers.data?.peers ?? [], [peers.data]);
  // Sessions are never filtered: they are what is going on, whatever the tickets are narrowed to.
  const running = useMemo(() => liveEverywhere(sessionList, peerList), [sessionList, peerList]);
  // Not before the tickets have answered: until then every ended ticket session looks cardless.
  const ticketsLoading = tickets.isPending || projects.isPending;
  const ended = useMemo(
    () => (ticketsLoading ? [] : endedLoose(sessionList, peerList, ticketList, projectList).filter((s) => !removing.has(looseKey(s)))),
    [ticketsLoading, sessionList, peerList, ticketList, projectList, removing],
  );

  const banner = tickets.data ? linearBanner(tickets.data) : null;
  // A failed refetch keeps the last data on screen; only a query that never had any is fatal, to its own part.
  const queries = [tickets, sessions, projects, tasks];
  const failed = [tickets, projects].find((q) => q.data === undefined && q.error);
  const stale = queries.find((q) => q.data !== undefined && q.error);
  const tasksError = tasks.data === undefined ? tasks.error : null;
  const retry = () => {
    for (const q of queries) if (q.error) void q.refetch();
  };

  // The sheet follows the ticket as refetches change it (its status, after a move made there).
  const openTicket = selectedTicket
    ? (tickets.data?.tickets.find((t) => t.identifier === selectedTicket.identifier) ?? selectedTicket)
    : null;
  // A ticket picked in the palette (Cmd-K): opened here once the tickets are in.
  const { pendingTicket, takeTicket } = usePendingTicket();
  useEffect(() => {
    if (!pendingTicket || !tickets.data) return;
    const found = tickets.data.tickets.find((t) => t.identifier === pendingTicket);
    if (found) setSelectedTicket(found);
    takeTicket();
  }, [pendingTicket, tickets.data, takeTicket]);

  const onNewTicket = useNewTicket();
  const onNewSession = useNewSession();
  // With one project picked, what is started here is most likely its own.
  const only = filters.projects.length === 1 && projectList.some((p) => p.name === filters.projects[0]) ? filters.projects[0] : undefined;

  return (
    <div className={cn("min-h-dvh overflow-x-clip pb-[var(--sab)]", PHONE_ACTIONS_SPACE)}>
      <TopBar current="home" project={only} />
      {/* No `@container` here: it could become what the fixed sessions column is placed in. */}
      <main className="flex flex-col gap-4 pt-4 pr-[max(1rem,var(--sar))] pb-6 pl-[max(1rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] lg:pl-[calc(var(--dock-width)+max(1.5rem,var(--sal)))]">
        <h1 className="sr-only">Home</h1>
        {(banner || stale?.error || tasksError) && (
          <div className={cn("flex flex-col gap-4", COLUMN)}>
            {banner && <Banner text={banner} />}
            {stale?.error && <Banner text={refreshBanner(errorText(stale.error, "error"), stale.dataUpdatedAt)} onRetry={retry} />}
            {tasksError && <Banner text={`Background tasks unavailable: ${errorText(tasksError, "error")}.`} onRetry={retry} />}
          </div>
        )}
        <SessionList
          sessions={running}
          tickets={ticketList}
          self={peers.data?.self ?? ""}
          peers={peerList}
          loading={sessions.data === undefined}
          error={sessions.data === undefined ? sessions.error : null}
          onRetry={retry}
        />
        <div className={cn("@container flex flex-col gap-4 max-lg:pt-4", COLUMN)}>
          <Tickets
            projects={projectList}
            tickets={ticketList}
            tasks={tasks.data ?? []}
            sessions={sessionList}
            // A ticket running on a peer is active too (RIC-617).
            liveSessions={running}
            loading={ticketsLoading}
            error={failed?.error ?? null}
            onRetry={retry}
            filters={filters}
            setFilters={setFilters}
            selectedTicket={selectedTicket?.identifier}
            onOpenTicket={setSelectedTicket}
            onDoneTicket={onDoneTicket}
          />
          <EndedSessions ended={ended} self={peers.data?.self ?? ""} peers={peerList} />
        </div>
      </main>
      <PhoneActions onNewTicket={() => onNewTicket(only)} onNewSession={() => onNewSession(only)} />
      {openTicket && <TicketSheet ticket={openTicket} onClose={() => setSelectedTicket(null)} />}
    </div>
  );
}
