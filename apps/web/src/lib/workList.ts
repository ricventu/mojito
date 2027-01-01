import type { PeerSnapshot, ProjectRow, TicketSummary } from "@mojito/shared";
import { byProjectName, filterBoard, groupBoard, STATUS_ORDER, type BoardSession } from "@/lib/board";
import { narrowsTickets, NO_FILTERS, type BoardFilters } from "@/lib/filters";
import { sessionGroups, type MachineGroup } from "@/lib/homeSessions";

export interface StatusGroup {
  /** A status of `STATUS_ORDER`, or "Other" for any status outside it. */
  status: string;
  tickets: TicketSummary[];
}

/** One project's work. A ticket with a live session is that session's row, never a second one. */
export interface WorkGroup {
  /** Null is General: the sessions of no project. */
  project: string | null;
  /** Mapped here: only then does it have tickets, and actions. */
  mapped: boolean;
  live: BoardSession[];
  /** The active tickets nobody is on, what is closest to done first. */
  waiting: StatusGroup[];
  /** Rows shown: live sessions and tickets. */
  count: number;
  /** Under the machine they ran on, as `sessionGroups` gives them. */
  ended: MachineGroup[];
  backlog: TicketSummary[];
  backlogOpen: boolean;
}

export interface WorkList {
  groups: WorkGroup[];
  /** Projects with no row: they wait behind one line at the foot. */
  quiet: WorkGroup[];
  /** Live sessions a project pick leaves out. Still listed: no filter hides an agent. */
  elsewhere: BoardSession[];
}

function byStatus(tickets: TicketSummary[]): StatusGroup[] {
  const groups = STATUS_ORDER.map((status) => ({ status, tickets: tickets.filter((t) => t.statusName === status) }));
  groups.push({ status: "Other", tickets: tickets.filter((t) => !STATUS_ORDER.includes(t.statusName)) });
  return groups.filter((g) => g.tickets.length > 0);
}

/**
 * The work list: one group per mapped project and per project only a session knows (a peer's, one no
 * longer mapped), by name, then General. In a group the live sessions come first, newest first, then the
 * tickets: nothing in that order changes while a session works, so no row moves under the reader.
 * Filters narrow the tickets; a group with a live session always stays.
 */
export function workList({
  projects,
  tickets,
  live,
  ended,
  filters: asked,
  self,
  peers,
}: {
  projects: ProjectRow[];
  /** Null when they never loaded: nothing can match a filter on them then, so only a project pick counts. */
  tickets: TicketSummary[] | null;
  /** `liveEverywhere`'s and `endedLoose`'s, in their order. */
  live: BoardSession[];
  ended: BoardSession[];
  filters: BoardFilters;
  self: string;
  peers: PeerSnapshot[];
}): WorkList {
  const filters = tickets === null ? { ...NO_FILTERS, projects: asked.projects } : asked;
  const narrowed = narrowsTickets(filters);
  const picked = (project: string | null) =>
    filters.projects.length === 0 || (project !== null && filters.projects.includes(project));
  const mapped = new Set(projects.map((p) => p.name));
  const sections = new Map(filterBoard(groupBoard(projects, tickets ?? []), filters, live).map((s) => [s.project, s]));
  const running = new Set(live.flatMap((s) => (s.ticket === null ? [] : [s.ticket])));
  const idle = (t: TicketSummary) => !running.has(t.identifier);

  const fromSessions = [...live, ...(narrowed ? [] : ended)].map((s) => s.project).filter(picked);
  const names = new Set<string | null>([...sections.keys(), ...fromSessions]);
  const ordered = [...names].sort((a, b) => (a === null ? 1 : b === null ? -1 : byProjectName(a, b)));

  const all = ordered.map((project): WorkGroup => {
    const section = project === null ? undefined : sections.get(project);
    const own = live.filter((s) => s.project === project);
    const waiting = byStatus((section?.active ?? []).filter(idle));
    return {
      project,
      mapped: project !== null && mapped.has(project),
      live: own,
      waiting,
      count: own.length + waiting.reduce((n, g) => n + g.tickets.length, 0),
      ended: sessionGroups(ended.filter((s) => s.project === project), self, peers).flatMap((g) => g.machines),
      backlog: (section?.backlog ?? []).filter(idle),
      backlogOpen: section?.backlogOpen ?? false,
    };
  });
  // Picked by name or matched in its backlog, a group without rows is still what was asked for.
  const isQuiet = (g: WorkGroup) => g.count === 0 && !g.backlogOpen && filters.projects.length === 0;
  return {
    groups: all.filter((g) => !isQuiet(g)),
    quiet: all.filter(isQuiet),
    elsewhere: live.filter((s) => !picked(s.project)),
  };
}
