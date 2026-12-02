import type { PeerSnapshot, SessionMeta, SessionState, TicketSummary } from "@mojito/shared";
import { docsHref } from "@/lib/docs/url";
import { gitHref } from "@/lib/git/url";
import { sessionHref } from "@/lib/host";
import { sessionLabel } from "@/lib/sidebar";

export type PaletteAction = { kind: "go"; href: string } | { kind: "new-ticket" } | { kind: "new-session" };

/** One row of the Cmd-K palette. `id` is unique; `search` is what a query is matched against. */
export interface PaletteItem {
  id: string;
  group: "Sessions" | "Actions" | "Pages" | "Projects";
  label: string;
  /** A second, dimmer line: a session's ticket title, project and host. */
  hint: string;
  /** A session's state, drawn as its dot. */
  state?: SessionState;
  search: string;
  action: PaletteAction;
}

interface Input {
  /** This instance's live sessions. */
  sessions: SessionMeta[];
  tickets: Pick<TicketSummary, "identifier" | "title">[];
  /** Online peers: their live sessions open in this client too. */
  peers: PeerSnapshot[];
  /** This instance's mapped projects, in display order. */
  projects: string[];
}

const PAGES = [
  { label: "Board", href: "/" },
  { label: "Services", href: "/docker" },
  { label: "Schedules", href: "/schedules" },
  { label: "Settings", href: "/settings" },
] as const;

function sessionItem(s: SessionMeta, host: string | null, tickets: Input["tickets"]): PaletteItem {
  const { primary, secondary } = sessionLabel(s, tickets);
  // A ticket's title; never a named session's id suffix, which says nothing here.
  const title = s.kind === "ticket" ? secondary : "";
  const hint = [title, s.project ?? "General", host].filter((part) => part !== null && part !== "").join(" · ");
  return {
    id: `session:${host ?? ""}:${s.id}`,
    group: "Sessions",
    label: primary,
    hint,
    state: s.state,
    search: `${primary} ${hint}`,
    action: { kind: "go", href: sessionHref(host, s.id) },
  };
}

/**
 * Everything the palette offers, in the order it lists them with no query: live sessions first
 * (newest first, this instance's then each online peer's — the reason to open it is usually to get
 * back to one), then the two creations, the pages, and each project's Git graph and Docs.
 */
export function paletteItems({ sessions, tickets, peers, projects }: Input): PaletteItem[] {
  const newest = (a: SessionMeta, b: SessionMeta) => b.createdAt - a.createdAt;
  const live = (list: SessionMeta[]) => list.filter((s) => s.state !== "ended").sort(newest);
  const peerTickets = (p: PeerSnapshot) => Object.entries(p.ticketTitles).map(([identifier, title]) => ({ identifier, title }));
  return [
    ...live(sessions).map((s) => sessionItem(s, null, tickets)),
    ...peers.filter((p) => p.online).flatMap((p) => live(p.sessions).map((s) => sessionItem(s, p.name, peerTickets(p)))),
    { id: "new-ticket", group: "Actions", label: "New ticket", hint: "", search: "new ticket create", action: { kind: "new-ticket" } },
    { id: "new-session", group: "Actions", label: "New session", hint: "", search: "new session terminal claude", action: { kind: "new-session" } },
    ...PAGES.map((p) => ({ id: `page:${p.href}`, group: "Pages" as const, label: p.label, hint: "", search: p.label, action: { kind: "go" as const, href: p.href } })),
    ...projects.flatMap((project) => [
      { id: `git:${project}`, group: "Projects" as const, label: `${project} · Git graph`, hint: "", search: `${project} git graph`, action: { kind: "go" as const, href: gitHref(project) } },
      { id: `docs:${project}`, group: "Projects" as const, label: `${project} · Docs`, hint: "", search: `${project} docs documents`, action: { kind: "go" as const, href: docsHref(project) } },
    ]),
  ];
}

/** The items whose text holds every word of `query` (any case, any order); all of them for a blank query. */
export function filterPalette(items: PaletteItem[], query: string): PaletteItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return items;
  return items.filter((item) => {
    const text = item.search.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
