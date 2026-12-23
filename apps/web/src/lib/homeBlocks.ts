import type { PeerSnapshot, ProjectRow, TicketSummary } from "@mojito/shared";
import { byProjectName, DESK_ORDER, filterBoard, groupBoard, LIST_ORDER, type BoardSession } from "@/lib/board";
import { narrowsTickets, NO_FILTERS, type BoardFilters } from "@/lib/filters";
import { sessionGroups, type MachineGroup } from "@/lib/homeSessions";

export interface StatusColumn {
  /** A status of `DESK_ORDER`, or "Other" for any status outside it. */
  status: string;
  tickets: TicketSummary[];
}

/** Everything Home shows of one project: its sessions, its tickets by status, its backlog. */
export interface HomeBlock {
  /** Null is General: the sessions of no project. */
  project: string | null;
  /** Mapped here: only then does it have tickets, and actions. */
  mapped: boolean;
  live: BoardSession[];
  /** Under the machine they ran on, as `sessionGroups` gives them. */
  ended: MachineGroup[];
  /** Empty when no active ticket is shown: the block is then one line. */
  columns: StatusColumn[];
  /** Active tickets shown. */
  count: number;
  backlog: TicketSummary[];
  backlogOpen: boolean;
}

/**
 * A project's active tickets by status, each keeping its order. Every column of `DESK_ORDER` is
 * there even when empty, so that they line up from one project to the next, unless a status filter
 * leaves it out; "Other" (a custom Linear status) only when it has a ticket. None at all without an
 * active ticket.
 */
export function statusColumns(active: TicketSummary[], statusFilter: readonly string[]): StatusColumn[] {
  if (active.length === 0) return [];
  const known: readonly string[] = DESK_ORDER;
  const columns: StatusColumn[] = DESK_ORDER.filter((s) => statusFilter.length === 0 || statusFilter.includes(s)).map((status) => ({
    status,
    tickets: active.filter((t) => t.statusName === status),
  }));
  const other = active.filter((t) => !known.includes(t.statusName));
  return other.length > 0 ? [...columns, { status: "Other", tickets: other }] : columns;
}

/** The same columns one under the other, for a narrow screen: what is closest to done first, the empty ones left out. */
export function columnsAsList(columns: StatusColumn[]): StatusColumn[] {
  return columns
    .filter((c) => c.tickets.length > 0)
    .sort((a, b) => LIST_ORDER.indexOf(a.status) - LIST_ORDER.indexOf(b.status));
}

/**
 * Home's blocks: one per mapped project, and one per project only a session knows (a peer's, one no
 * longer mapped), by name, then General when it has a session. A project pick keeps the picked
 * ones. A filter on tickets keeps the projects with a match, so none that has only sessions; a
 * block that stays keeps all of its sessions, which no filter narrows.
 */
export function homeBlocks({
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
}): HomeBlock[] {
  const filters = tickets === null ? { ...NO_FILTERS, projects: asked.projects } : asked;
  const mapped = new Set(projects.map((p) => p.name));
  const sections = new Map(filterBoard(groupBoard(projects, tickets ?? []), filters, live).map((s) => [s.project, s]));
  const picked = (project: string | null) =>
    filters.projects.length === 0 || (project !== null && filters.projects.includes(project));
  const onlySessions = narrowsTickets(filters)
    ? []
    : [...live, ...ended].map((s) => s.project).filter((p) => (p === null || !mapped.has(p)) && picked(p));
  const names = [...new Set([...sections.keys(), ...onlySessions.filter((p) => p !== null)])].sort(byProjectName);

  return [...names, ...(onlySessions.includes(null) ? [null] : [])].map((project) => {
    const section = project === null ? undefined : sections.get(project);
    const active = section?.active ?? [];
    return {
      project,
      mapped: project !== null && mapped.has(project),
      live: live.filter((s) => s.project === project),
      ended: sessionGroups(ended.filter((s) => s.project === project), self, peers).flatMap((g) => g.machines),
      columns: statusColumns(active, filters.statuses),
      count: active.length,
      backlog: section?.backlog ?? [],
      backlogOpen: section?.backlogOpen ?? false,
    };
  });
}
