import { useMemo } from "react";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useQuickDoneHidden } from "@/hooks/useQuickDone";
import { useRemovingSessions } from "@/hooks/useRemoveSession";
import { useSessions } from "@/hooks/useSessions";
import { useTickets } from "@/hooks/useTickets";
import { looseKey } from "@/lib/board";
import type { BoardFilters } from "@/lib/filters";
import { endedLoose, liveEverywhere } from "@/lib/homeSessions";
import { workList } from "@/lib/workList";

/** All the work there is, as the list and the rail count it (`workList`), with the queries behind it. */
export function useWork(filters: BoardFilters) {
  const tickets = useTickets();
  const sessions = useSessions();
  const projects = useProjects();
  const peersQuery = usePeers();
  const answer = peersQuery.data;

  // A Remove waiting out its Undo takes the row off at once, and so does a quick Done.
  const removing = useRemovingSessions();
  const doneHidden = useQuickDoneHidden();
  const sessionList = useMemo(() => (sessions.data ?? []).filter((s) => !removing.has(looseKey(s))), [sessions.data, removing]);
  const ticketList = useMemo(() => (tickets.data?.tickets ?? []).filter((t) => !doneHidden.has(t.identifier)), [tickets.data, doneHidden]);
  const projectList = useMemo(() => projects.data ?? [], [projects.data]);
  const peers = useMemo(() => answer?.peers ?? [], [answer]);
  const self = answer?.self ?? "";

  const live = useMemo(() => liveEverywhere(sessionList, peers), [sessionList, peers]);
  // Not before the tickets have answered, or failed: until then every ended ticket session looks rowless.
  const loading = tickets.isPending || projects.isPending;
  const ended = useMemo(
    () => (loading ? [] : endedLoose(sessionList, peers, ticketList, projectList).filter((s) => !removing.has(looseKey(s)))),
    [loading, sessionList, peers, ticketList, projectList, removing],
  );
  /** Every part has answered or failed: no more rows are on their way. */
  const settled = !loading && !sessions.isPending && !peersQuery.isPending;
  const ticketsFailed = tickets.data === undefined && tickets.error !== null;
  const work = useMemo(
    () => workList({ projects: projectList, tickets: ticketsFailed ? null : ticketList, live, ended, filters, self, peers }),
    [projectList, ticketsFailed, ticketList, live, ended, filters, self, peers],
  );
  return { tickets, sessions, projects, ticketList, projectList, peers, self, live, loading, settled, ticketsFailed, work };
}
