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
import { linearBanner, refreshBanner } from "@/lib/board";
import { endedLoose, liveEverywhere } from "@/lib/homeSessions";
import { cn } from "@/lib/utils";
import { Banner, errorText, LoadError } from "./notices";
import { PHONE_ACTIONS_SPACE, PhoneActions } from "./PhoneActions";
import { SessionList } from "./SessionList";
import { Tickets } from "./Tickets";

/**
 * The home page: every live session first, then the active tickets. The two load and fail apart: a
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
  const sessionList = useMemo(() => (sessions.data ?? []).filter((s) => !removing.has(s.id)), [sessions.data, removing]);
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
    () => (ticketsLoading ? [] : endedLoose(sessionList, ticketList, projectList)),
    [ticketsLoading, sessionList, ticketList, projectList],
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
    // A docked sidebar (AppShell) is fixed on the left and pays its own insets; the page starts after it.
    <div className={cn("min-h-dvh overflow-x-clip pb-[var(--sab)] pl-[var(--dock-width)]", PHONE_ACTIONS_SPACE)}>
      <TopBar current="home" project={only} />
      <main className="@container mx-auto flex max-w-[120rem] flex-col gap-4 px-4 pt-4 pr-[max(1rem,var(--sar))] pb-6 pl-[max(1rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] lg:pl-[max(1.5rem,var(--sal))]">
        <h1 className="sr-only">Home</h1>
        {banner && <Banner text={banner} />}
        {stale?.error && <Banner text={refreshBanner(errorText(stale.error, "error"), stale.dataUpdatedAt)} onRetry={retry} />}
        {tasksError && <Banner text={`Background tasks unavailable: ${errorText(tasksError, "error")}.`} onRetry={retry} />}
        {sessions.data ? (
          <SessionList sessions={running} ended={ended} tickets={ticketList} peers={peerList} />
        ) : sessions.error ? (
          <LoadError what="The sessions" error={sessions.error} onRetry={retry} />
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
        <div className="pt-4">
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
        </div>
      </main>
      <PhoneActions onNewTicket={() => onNewTicket(only)} onNewSession={() => onNewSession(only)} />
      {openTicket && <TicketSheet ticket={openTicket} onClose={() => setSelectedTicket(null)} />}
    </div>
  );
}
