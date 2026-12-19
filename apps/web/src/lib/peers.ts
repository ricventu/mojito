import type { PeerSnapshot, PeersAnswer, SessionMeta, TicketSummary } from "@mojito/shared";
import { byProjectName } from "@/lib/board";
import { withLaunched } from "@/lib/launch";

/**
 * A page of a peer's own client, logged in: its first-visit `?token=` handoff takes the token
 * this client already holds (every instance shares one), stores it and strips it from the url.
 * Only the sidebar band's ↗ uses it, in the same tab: a peer's sessions, git and docs open in
 * this client (`?host=`).
 */
export function peerHref(peer: Pick<PeerSnapshot, "url">, path: string, token: string): string {
  return `${peer.url}${path}?token=${encodeURIComponent(token)}`;
}

/**
 * The tab title: this instance's name first, so a glance at the tab says whose board it is, and
 * how many sessions wait on the human (every host's) before it — a background tab still says so.
 */
export function appTitle(self: string | undefined, waiting = 0): string {
  const name = self ? `${self} · Mojito` : "Mojito";
  return waiting > 0 ? `(${waiting}) ${name}` : name;
}

/** A session waiting on the human, and where: `host` null is this instance. */
export interface WaitingSession {
  session: SessionMeta;
  host: string | null;
}

/**
 * Every session waiting on the human, this instance's and each online peer's, the one waiting
 * longest first: the board's pill counts them all and opens that one (a waiting agent on the
 * other machine is no less waiting).
 */
export function waitingEverywhere(local: SessionMeta[], peers: PeerSnapshot[]): WaitingSession[] {
  const here = local.map((session) => ({ session, host: null }));
  const there = peers.filter((p) => p.online).flatMap((p) => p.sessions.map((session) => ({ session, host: p.name })));
  return [...here, ...there]
    .filter((w) => w.session.state === "needs-input")
    .sort((a, b) => a.session.lastEventAt - b.session.lastEventAt);
}

/** A waiting session's key across hosts: ids are unique per instance only. */
export const waitingKey = (w: WaitingSession): string => `${w.host ?? ""}/${w.session.id}`;

/** Those waiting besides the session on screen: what the terminal's Home button marks with a dot. */
export function othersWaiting(waiting: WaitingSession[], current: { host: string | null; id: string }): WaitingSession[] {
  return waiting.filter((w) => w.host !== current.host || w.session.id !== current.id);
}

/** The sessions in `now` that were not waiting in `before` (keys of `waitingKey`): what to announce. */
export function newlyWaiting(before: ReadonlySet<string>, now: WaitingSession[]): WaitingSession[] {
  return now.filter((w) => !before.has(waitingKey(w)));
}

/**
 * The offline peers that may still run this ticket's agent. Mojito writes In Progress at launch,
 * and an offline peer's snapshot is empty: an In Progress ticket with no session in sight may be
 * running there, and a Launch would start a second agent on it. Empty for any other status.
 */
export function offlineRisk(ticket: Pick<TicketSummary, "statusName">, peers: PeerSnapshot[]): string[] {
  if (ticket.statusName !== "In Progress") return [];
  return peers.filter((p) => !p.online).map((p) => p.name);
}

/** Where a ticket can run: `peer` null is this instance. */
export interface LaunchHost {
  name: string;
  peer: PeerSnapshot | null;
}

/**
 * This instance first (the ticket is on its board, so its project is mapped here), then every
 * online peer that maps the ticket's project — a peer with no checkout of it cannot run it.
 */
export function launchHosts(ticket: Pick<TicketSummary, "project">, self: string, peers: PeerSnapshot[]): LaunchHost[] {
  const project = ticket.project;
  const others = project === null ? [] : peers.filter((p) => p.online && p.projects.includes(project));
  return [{ name: self, peer: null }, ...others.map((p) => ({ name: p.name, peer: p }))];
}

/**
 * The projects a free session can start in: this instance's and every online peer's, once
 * each, in display order. A project only a peer maps is launchable there (`freeLaunchHosts`).
 */
export function freeLaunchProjects(selfProjects: string[], peers: PeerSnapshot[]): string[] {
  const online = peers.filter((p) => p.online).flatMap((p) => p.projects);
  return [...new Set([...selfProjects, ...online])].sort(byProjectName);
}

/** A host in the new-session sheet's "Run on": `unavailable` says why it cannot run the pick, null when it can. */
export interface FreeLaunchHost extends LaunchHost {
  unavailable: string | null;
}

/**
 * Every host a free session could run on, this instance first, then each peer (RIC-620): one
 * that cannot run the picked project stays listed with the reason — offline, or no checkout of
 * it — so the choice is always visible and never a surprise. General (`null`) needs no checkout
 * (it starts in the home directory), so every online host can run it.
 */
export function freeLaunchHosts(project: string | null, self: string, selfProjects: string[], peers: PeerSnapshot[]): FreeLaunchHost[] {
  const missing = (projects: string[]) => (project === null || projects.includes(project) ? null : `no ${project} here`);
  return [
    { name: self, peer: null, unavailable: missing(selfProjects) },
    ...peers.map((p) => ({ name: p.name, peer: p, unavailable: p.online ? missing(p.projects) : "offline" })),
  ];
}

/**
 * A ticket already running on another instance (a snapshot's `sessions` are the live ones). The ticket
 * sheet shows it instead of a Launch that would start a second agent on the same ticket.
 */
export function peerSessionForTicket(peers: PeerSnapshot[], ticket: string): { peer: PeerSnapshot; session: SessionMeta } | null {
  for (const peer of peers) {
    const session = peer.sessions.find((s) => s.kind === "ticket" && s.ticket === ticket);
    if (session) return { peer, session };
  }
  return null;
}

/**
 * The session a ticket card shows: a live one here, else a live one on a peer, else an ended one
 * here — the ticket sheet's order (a peer's ended ones are in Home's list only). The machine is not
 * on the card: the session's own row says it.
 */
export function cardSession(local: SessionMeta | null, peers: PeerSnapshot[], ticket: string): SessionMeta | null {
  if (local && local.state !== "ended") return local;
  return peerSessionForTicket(peers, ticket)?.session ?? local;
}

/** A session launched or resumed on `peerName`, into the cached answer, until its `peers.updated` arrives (`withLaunched`). */
export function withPeerSession(answer: PeersAnswer | undefined, peerName: string, session: SessionMeta): PeersAnswer | undefined {
  if (!answer || !answer.peers.some((p) => p.name === peerName)) return answer;
  return {
    ...answer,
    peers: answer.peers.map((p) =>
      p.name === peerName
        ? { ...p, sessions: withLaunched(p.sessions, session) ?? [], ended: p.ended?.filter((s) => s.id !== session.id) }
        : p,
    ),
  };
}

/** An ended session `peerName` has forgotten, out of the cached answer until its `peers.updated` arrives. */
export function withoutPeerEnded(answer: PeersAnswer | undefined, peerName: string, id: string): PeersAnswer | undefined {
  if (!answer) return answer;
  return {
    ...answer,
    peers: answer.peers.map((p) => (p.name === peerName ? { ...p, ended: p.ended?.filter((s) => s.id !== id) } : p)),
  };
}

/**
 * `peers.updated` applied to the cached answer: the peer replaced in place, by name. An event
 * without `ended` says those did not change, so the ones held stay.
 */
export function replacePeer(answer: PeersAnswer | undefined, peer: PeerSnapshot): PeersAnswer | undefined {
  if (!answer || !answer.peers.some((p) => p.name === peer.name)) return answer;
  return { ...answer, peers: answer.peers.map((p) => (p.name === peer.name ? { ...peer, ended: peer.ended ?? p.ended } : p)) };
}
