import type { PeerSnapshot, ProjectRow, SessionMeta, TicketSummary } from "@mojito/shared";
import { byProject, startedLabel, type BoardSession } from "@/lib/board";

/**
 * Every live session, this instance's and each online peer's (with its `host`): Home's list and
 * the work list. A project's together, by name with General last, in it each
 * machine's (this one first, then the peers as listed), then newest first: nothing that changes while a session lives, so no row moves when one changes state. The ended ones are `endedLoose`'s.
 */
export function liveEverywhere(local: SessionMeta[], peers: PeerSnapshot[]): BoardSession[] {
  const live = (sessions: BoardSession[]) =>
    sessions.filter((s) => s.state !== "ended").sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  const all = [
    ...live(local),
    ...peers.filter((p) => p.online).flatMap((p) => live(p.sessions.map((s) => ({ ...s, host: p.name })))),
  ];
  return byProject(all).flatMap((g) => g.sessions);
}

/**
 * The last whole sentences of a message that fit in `max` characters: the end, where a question
 * sits, rather than the start a line clamp would keep. When they fill less than half of it (a last
 * sentence too long on its own, or one that says little without what comes before: "First rebase on
 * origin/main."), the last `max` characters instead, cut at a word.
 */
export function closingTail(text: string, max = 140): string {
  if (text.length <= max) return text;
  const sentences = text.split(/(?<=[.!?…])\s+/);
  let tail = "";
  for (const sentence of sentences.reverse()) {
    const longer = tail === "" ? sentence : `${sentence} ${tail}`;
    if (longer.length > max) break;
    tail = longer;
  }
  if (tail.length >= max / 2) return tail;
  const cut = text.slice(-max);
  return `…${cut.slice(cut.indexOf(" ") + 1)}`;
}

/**
 * What a session's row says under its name: what it is blocked on, else the end of claude's last
 * message, muted while the session works (more is coming). Null when there is none: no turn yet, one
 * claude has said nothing in so far, or a peer on a build that sends none.
 */
export function rowMessage(s: SessionMeta): { text: string; tone: "normal" | "muted" | "alert" } | null {
  if (s.state === "needs-input") return s.alert ? { text: s.alert, tone: "alert" } : null;
  if (!s.lastMessage) return null;
  return { text: s.lastMessage, tone: s.state === "idle" ? "normal" : "muted" };
}

/**
 * When a session last stopped: "since …" for a blocked one, beside its Needs you; the time alone for
 * an idle one, which has no word to go with. Null for one at work, and for a shell, which has no turns.
 */
export function sinceLabel(s: SessionMeta, now: number = Date.now()): string | null {
  if (s.kind === "shell" || (s.state !== "idle" && s.state !== "needs-input")) return null;
  const at = startedLabel(s.lastEventAt, now);
  return s.state === "idle" ? at : `since ${at.replace("Yesterday", "yesterday")}`;
}

/** A ticket session's title: this instance's, else the one its peer sent; "" when neither knows it. */
export function ticketTitle(s: BoardSession, tickets: Pick<TicketSummary, "identifier" | "title">[], peers: PeerSnapshot[]): string {
  if (s.ticket === null) return "";
  return (
    tickets.find((t) => t.identifier === s.ticket)?.title ?? peers.find((p) => p.name === s.host)?.ticketTitles[s.ticket] ?? ""
  );
}

/** The machine a session runs on, by name, this one's (`self`) too; null while there is only one. */
export function machineOf(s: Pick<BoardSession, "host">, self: string, peers: PeerSnapshot[]): string | null {
  return peers.length > 0 ? (s.host ?? self) : null;
}

export interface MachineGroup {
  /** Its name, this one's too; null while there is only one machine. */
  machine: string | null;
  sessions: BoardSession[];
}

/**
 * Sessions (`liveEverywhere`'s, `endedLoose`'s) under their project and, in it, under the machine they run on: a
 * machine is named once over its sessions, not on every row. `self` is this instance's name.
 */
export function sessionGroups(
  sessions: BoardSession[],
  self: string,
  peers: PeerSnapshot[],
): { project: string | null; machines: MachineGroup[] }[] {
  return byProject(sessions).map(({ project, sessions: own }) => {
    const machines = new Map<string | null, BoardSession[]>();
    for (const s of own) {
      const machine = machineOf(s, self, peers);
      machines.set(machine, [...(machines.get(machine) ?? []), s]);
    }
    return { project, machines: [...machines].map(([machine, list]) => ({ machine, sessions: list })) };
  });
}

/** Which machines are missing from the list; null when none is. */
export function offlineLine(peers: PeerSnapshot[]): string | null {
  const off = peers.filter((p) => !p.online).map((p) => p.name);
  if (off.length === 0) return null;
  if (off.length === 1) return `${off[0]} is offline, its sessions are not shown.`;
  return `${off.slice(0, -1).join(", ")} and ${off[off.length - 1]} are offline, their sessions are not shown.`;
}

/**
 * The ended sessions, this instance's then each online peer's (with its `host`), newest first in
 * each; `sessionGroups` puts them under their project and machine. This instance's go without those
 * whose ticket has a row here: their Resume is on the ticket's page. A ticket with no row (closed,
 * or of a project not mapped) has no other place to be resumed from, and neither has a peer's: the
 * sheet resumes this instance's only. One live again is left out, whatever a late answer still says:
 * a session is never in both lists.
 */
export function endedLoose(
  sessions: SessionMeta[],
  peers: PeerSnapshot[],
  tickets: TicketSummary[],
  projects: ProjectRow[],
): BoardSession[] {
  const mapped = new Set(projects.map((p) => p.name));
  const carded = new Set(tickets.filter((t) => t.project !== null && mapped.has(t.project)).map((t) => t.identifier));
  const newestFirst = (list: BoardSession[]) => list.sort((a, b) => b.createdAt - a.createdAt);
  return [
    ...newestFirst(sessions.filter((s) => s.state === "ended" && !(s.kind === "ticket" && s.ticket !== null && carded.has(s.ticket)))),
    ...peers.filter((p) => p.online).flatMap((p) => {
      const live = new Set(p.sessions.map((s) => s.id));
      return newestFirst((p.ended ?? []).filter((s) => !live.has(s.id)).map((s) => ({ ...s, host: p.name })));
    }),
  ];
}
