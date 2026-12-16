import type { PeerSnapshot, ProjectRow, SessionMeta, TicketSummary } from "@mojito/shared";
import { byProject, startedLabel, type BoardSession } from "@/lib/board";

/**
 * Every live session, this instance's and each online peer's (with its `host`): Home's list and
 * the terminal's sidebar. A project's together, in board order with General last, then newest
 * first: nothing that changes while a session lives, so no row moves when one changes state. A peer's ended ones never show: their rows are the peer's own.
 */
export function liveEverywhere(local: SessionMeta[], peers: PeerSnapshot[]): BoardSession[] {
  const all: BoardSession[] = [
    ...local,
    ...peers.filter((p) => p.online).flatMap((p) => p.sessions.map((s) => ({ ...s, host: p.name }))),
  ];
  const live = all.filter((s) => s.state !== "ended").sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  return byProject(live).flatMap((g) => g.sessions);
}

/**
 * The last whole sentences of a message that fit in `max` characters: the end, where a question
 * sits, rather than the start a line clamp would keep. A last sentence too long on its own is cut
 * at a word.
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
  if (tail !== "") return tail;
  const cut = text.slice(-max);
  return `…${cut.slice(cut.indexOf(" ") + 1)}`;
}

/**
 * What a session's row says under its name: what it is blocked on, else the end of claude's last
 * message, muted while the session works (it is the previous turn's). Null when there is none: no
 * turn yet, or a peer on a build that sends none.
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

/** A ticket session's title: this board's, else the one its peer sent; "" when neither knows it. */
export function ticketTitle(s: BoardSession, tickets: Pick<TicketSummary, "identifier" | "title">[], peers: PeerSnapshot[]): string {
  if (s.ticket === null) return "";
  return (
    tickets.find((t) => t.identifier === s.ticket)?.title ?? peers.find((p) => p.name === s.host)?.ticketTitles[s.ticket] ?? ""
  );
}

/** The machine a session runs on (`self` is this one's name), named once there is more than one; null otherwise. */
export function machineName(s: BoardSession, self: string, peers: PeerSnapshot[]): string | null {
  return peers.length > 0 ? (s.host ?? self) : null;
}

/** Which machines are missing from the list; null when none is. */
export function offlineLine(peers: PeerSnapshot[]): string | null {
  const off = peers.filter((p) => !p.online).map((p) => p.name);
  if (off.length === 0) return null;
  if (off.length === 1) return `${off[0]} is offline, its sessions are not shown.`;
  return `${off.slice(0, -1).join(", ")} and ${off[off.length - 1]} are offline, their sessions are not shown.`;
}

/**
 * This instance's ended sessions, newest first, without those whose ticket has a card here: their
 * Resume is in the ticket's sheet. A ticket with no card (closed, or of a project not mapped) has
 * no other place to be resumed from.
 */
export function endedLoose(sessions: SessionMeta[], tickets: TicketSummary[], projects: ProjectRow[]): SessionMeta[] {
  const mapped = new Set(projects.map((p) => p.name));
  const carded = new Set(tickets.filter((t) => t.project !== null && mapped.has(t.project)).map((t) => t.identifier));
  return sessions
    .filter((s) => s.state === "ended" && !(s.kind === "ticket" && s.ticket !== null && carded.has(s.ticket)))
    .sort((a, b) => b.createdAt - a.createdAt);
}
