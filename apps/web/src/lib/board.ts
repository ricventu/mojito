import type { BoardTickets, ProjectRow, SessionMeta, TaskRecord, TicketSummary } from "@mojito/shared";
import type { BoardFilters } from "@/lib/filters";
import { priorityInfo, priorityRank, ticketPriority } from "@/lib/priority";

/** Board order of the active statuses; any other non-Backlog status sorts after the last of these. */
export const STATUS_ORDER = ["In Review", "In Progress", "Todo"];

export const DONE_STATUS = "Done";

/** Done is the human's call, offered once the session has handed the ticket over for review. */
export const canMarkDone = (status: string): boolean => status === "In Review";

/** A session in a list across machines: `host` is the peer it runs on, absent for this instance. */
export type BoardSession = SessionMeta & { host?: string };

/** A row's React key: ids are unique per instance only (`mj-<slug>-git` exists on every one). */
export const looseKey = (s: BoardSession): string => `${s.host ?? ""}/${s.id}`;

/** A mapped project's tickets. */
export interface BoardSection {
  project: string;
  active: TicketSummary[];
  backlog: TicketSummary[];
  /** Whether the Backlog group starts open: a Backlog status filter, a search or the active-sessions filter is looking inside it. */
  backlogOpen: boolean;
}

function statusRank(statusName: string): number {
  const i = STATUS_ORDER.indexOf(statusName);
  return i === -1 ? STATUS_ORDER.length : i;
}

/** Display order of project names (sections, sidebar groups, the filter sheet): a fixed locale, the same on every device. */
export const byProjectName = (a: string, b: string): number => a.localeCompare(b, "en");

/** The number after the last dash, so RIC-9 sorts before RIC-10. */
function ticketNumber(identifier: string): number {
  return Number(identifier.slice(identifier.lastIndexOf("-") + 1)) || 0;
}

function byIdentifier(a: TicketSummary, b: TicketSummary): number {
  const prefixA = a.identifier.slice(0, a.identifier.lastIndexOf("-"));
  const prefixB = b.identifier.slice(0, b.identifier.lastIndexOf("-"));
  return prefixA.localeCompare(prefixB) || ticketNumber(a.identifier) - ticketNumber(b.identifier);
}

/** Urgent → Low, then No priority (RIC-610), then by number. */
function byPriorityThenIdentifier(a: TicketSummary, b: TicketSummary): number {
  return priorityRank(ticketPriority(a)) - priorityRank(ticketPriority(b)) || byIdentifier(a, b);
}

function byStatusThenPriority(a: TicketSummary, b: TicketSummary): number {
  return statusRank(a.statusName) - statusRank(b.statusName) || byPriorityThenIdentifier(a, b);
}

/**
 * One section per configured project, alphabetical, tickets placed by their own project name; a
 * project with none keeps its section (RIC-592). A ticket of a project not mapped gets no card.
 */
export function groupBoard(projects: ProjectRow[], tickets: TicketSummary[]): BoardSection[] {
  return projects
    .map((p) => p.name)
    .sort(byProjectName)
    .map((project) => {
      const own = tickets.filter((t) => t.project === project);
      return {
        project,
        active: own.filter((t) => t.statusName !== "Backlog").sort(byStatusThenPriority),
        backlog: own.filter((t) => t.statusName === "Backlog").sort(byPriorityThenIdentifier),
        backlogOpen: false,
      };
    });
}

/**
 * The tickets narrowed by the url filters, after `groupBoard`. A project filter keeps those
 * sections. A status filter keeps those active tickets (any status outside `FILTER_STATUSES` is
 * hidden with it) and shows Backlog only if selected. A priority filter keeps the tickets with any
 * of those priorities (`none` also takes a ticket with no priority sent), a label filter those
 * carrying any of those labels (by exact name). `live` keeps the tickets with a live session among
 * `sessions` — this instance's and the peers' (RIC-617: a ticket running on another machine is
 * active too). `q` matches identifier, title and labels. Anything looking for a match opens the
 * Backlog holding one. A section left empty is dropped once a filter other than the project's
 * narrows the board; with none, an empty project stays, and so does one a project filter selects.
 * Sessions are never filtered: they are a list of their own (`liveEverywhere`).
 */
export function filterBoard(sections: BoardSection[], f: BoardFilters, sessions: SessionMeta[]): BoardSection[] {
  const q = f.q.trim().toLowerCase();
  const hasStatus = f.statuses.length > 0;
  const hasLabel = f.labels.length > 0;
  const hasPriority = f.priorities.length > 0;
  const has = (text: string) => text.toLowerCase().includes(q);
  const liveTickets = new Set(sessions.filter((s) => s.state !== "ended").map((s) => s.ticket));
  const ticketMatches = (t: TicketSummary) =>
    (!hasPriority || f.priorities.includes(priorityInfo(ticketPriority(t)).key)) &&
    (!hasLabel || t.labels.some((l) => f.labels.includes(l))) &&
    (!f.live || liveTickets.has(t.identifier)) &&
    (q === "" || has(t.identifier) || has(t.title) || t.labels.some(has));
  const backlogShown = !hasStatus || f.statuses.includes("Backlog");
  const narrowed = hasStatus || hasPriority || hasLabel || f.live || q !== "";

  return sections
    .filter((s) => f.projects.length === 0 || f.projects.includes(s.project))
    .map((s) => {
      const backlog = backlogShown ? s.backlog.filter(ticketMatches) : [];
      return {
        project: s.project,
        active: s.active.filter((t) => (!hasStatus || f.statuses.includes(t.statusName)) && ticketMatches(t)),
        backlog,
        backlogOpen: backlog.length > 0 && (f.statuses.includes("Backlog") || hasPriority || hasLabel || f.live || q !== ""),
      };
    })
    .filter((s) => !narrowed || s.active.length + s.backlog.length > 0);
}

/** The desk's status columns, in workflow order left to right (the list reads the other way: STATUS_ORDER). */
export const DESK_ORDER = ["Todo", "In Progress", "In Review"] as const;

export interface DeskGroup {
  project: string;
  tickets: TicketSummary[];
}

export interface DeskColumn {
  /** A status of `DESK_ORDER`, or "Other" for any status outside it. */
  status: string;
  /** Tickets in the column, every project together. */
  count: number;
  /** One group per project with a ticket here, in the sections' (board) order. */
  groups: DeskGroup[];
}

/**
 * The wide board's columns: every section's active tickets by status, then by project. Every
 * column of `DESK_ORDER` is there even when empty, unless a status filter leaves it out; an
 * "Other" column (a custom Linear status) only when it has a ticket. A project with nothing in a
 * column has no group there. Each group keeps its section's order (priority, then number).
 */
export function deskColumns(sections: BoardSection[], statusFilter: readonly string[]): DeskColumn[] {
  const known: readonly string[] = DESK_ORDER;
  const column = (status: string, inColumn: (t: TicketSummary) => boolean): DeskColumn => {
    const groups = sections
      .map((s) => ({ project: s.project, tickets: s.active.filter(inColumn) }))
      .filter((g) => g.tickets.length > 0);
    return { status, count: groups.reduce((n, g) => n + g.tickets.length, 0), groups };
  };
  const columns = DESK_ORDER.filter((s) => statusFilter.length === 0 || statusFilter.includes(s)).map((status) =>
    column(status, (t) => t.statusName === status),
  );
  const other = column("Other", (t) => !known.includes(t.statusName));
  if (other.count > 0) columns.push(other);
  return columns;
}

export interface RailRow {
  project: string;
  todo: number;
  progress: number;
  review: number;
  /** One of the project's sessions here waits on the human. */
  waiting: boolean;
}

/**
 * The Projects rail: every mapped project in board order with its ticket counts, read before any
 * filter (the rail is a stable map of the whole board), and whether a session of it waits.
 */
export function railRows(projects: ProjectRow[], tickets: TicketSummary[], sessions: SessionMeta[]): RailRow[] {
  return projects
    .map((p) => p.name)
    .sort(byProjectName)
    .map((project) => {
      const own = tickets.filter((t) => t.project === project);
      const count = (status: string) => own.filter((t) => t.statusName === status).length;
      return {
        project,
        todo: count("Todo"),
        progress: count("In Progress"),
        review: count("In Review"),
        waiting: sessions.some((s) => s.project === project && s.state === "needs-input"),
      };
    });
}

export interface SessionGroup<T extends SessionMeta = SessionMeta> {
  /** `null` is General: a session with no project. */
  project: string | null;
  sessions: T[];
}

/**
 * Sessions under their project, for the terminal's sidebar: projects in board order, General last,
 * each group keeping the order it was given.
 */
export function byProject<T extends SessionMeta>(sessions: T[]): SessionGroup<T>[] {
  const names = [...new Set(sessions.map((s) => s.project).filter((p): p is string => p !== null))].sort(byProjectName);
  return [...names, null]
    .map((project) => ({ project, sessions: sessions.filter((s) => s.project === project) }))
    .filter((g) => g.sessions.length > 0);
}

/** How many cards a capped group (Todo, and In Review on the desk) shows before "Show N more". */
export const TODO_CAP = 5;

/**
 * The desk's columns whose project groups are capped: Todo (the queue) and In Review (the
 * human's, where one project's fourteen cards pushed every other group off the screen).
 */
export const CAPPED_COLUMNS: ReadonlySet<string> = new Set(["Todo", "In Review"]);

/** Whether groups are capped: on a plain board only — a search, priority, label or `live` filter must never hide a match. */
export const capsTodo = (f: BoardFilters): boolean =>
  f.q.trim() === "" && f.priorities.length === 0 && f.labels.length === 0 && !f.live;

/**
 * A list section's active tickets with its Todo capped (`active` is in `STATUS_ORDER`, so Todo
 * comes last): every In Review and In Progress card, the first `cap` Todo ones, and how many
 * more there are. On a phone forty Todo cards stood between a project and the next one.
 */
export function capActive(active: TicketSummary[], cap: number): { shown: TicketSummary[]; more: number } {
  const todo = active.filter((t) => t.statusName === "Todo");
  if (todo.length <= cap) return { shown: active, more: 0 };
  const hidden = new Set(todo.slice(cap));
  return { shown: active.filter((t) => !hidden.has(t)), more: hidden.size };
}

/** Whether a section holds nothing to show. */
export const isEmptySection = (s: BoardSection): boolean => s.active.length + s.backlog.length === 0;

/**
 * The list's sections split for a phone: those holding something, in board order, and the empty
 * projects, which fold into one line instead of a header each.
 */
export function splitQuiet(sections: BoardSection[]): { busy: BoardSection[]; quiet: BoardSection[] } {
  return { busy: sections.filter((s) => !isEmptySection(s)), quiet: sections.filter(isEmptySection) };
}

/**
 * The banner for a refetch that failed while the board keeps its last data: what failed, and
 * since when the board is unchanged (`at`, the last good read, 0 for unknown).
 */
export function refreshBanner(message: string, at: number): string {
  return at > 0 ? `Refresh failed: ${message}. Showing data from ${clock(at)}.` : `Refresh failed: ${message}.`;
}

/** The ticket's live session if it has one, else the most recent one; `null` when it never had any. */
export function sessionForTicket(sessions: SessionMeta[], identifier: string): SessionMeta | null {
  const mine = sessions
    .filter((s) => s.ticket === identifier)
    .sort((a, b) => b.lastEventAt - a.lastEventAt);
  return mine.find((s) => s.state !== "ended") ?? mine[0] ?? null;
}

/**
 * The ticket a create-ticket task made, once it is on the board: `null` before the poll that
 * follows the creation has answered, and for a ticket closed since (the board holds open ones only).
 */
export function taskTicket(task: Pick<TaskRecord, "result">, tickets: TicketSummary[]): TicketSummary | null {
  const identifier = task.result?.identifier;
  return tickets.find((t) => t.identifier === identifier) ?? null;
}

/** Sessions waiting on the human, the one waiting longest first. */
export function needsInput(sessions: SessionMeta[]): SessionMeta[] {
  return sessions.filter((s) => s.state === "needs-input").sort((a, b) => a.lastEventAt - b.lastEventAt);
}

/** Local HH:MM. */
export function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * When a session started, read from `now`: the time alone today, "Yesterday 21:32", the weekday
 * within the last week, else the date — a bare time on a list spanning days reads as today.
 */
export function startedLabel(ms: number, now: number = Date.now()): string {
  const d = new Date(ms);
  const midnight = (t: number) => {
    const x = new Date(t);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  };
  const days = Math.round((midnight(now) - midnight(ms)) / 86_400_000);
  if (days <= 0) return clock(ms);
  if (days === 1) return `Yesterday ${clock(ms)}`;
  if (days < 7) return `${WEEKDAYS[d.getDay()]} ${clock(ms)}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${clock(ms)}`;
}

/** The banner text for a failed Linear poll, or `null` when the list is fresh. */
export function linearBanner(t: BoardTickets): string | null {
  if (!t.stale && !t.error) return null;
  if (t.fetchedAt !== null) return `Linear unreachable — data from ${clock(t.fetchedAt)}`;
  return t.error ? `Linear unreachable: ${t.error}` : "Linear unreachable";
}
