import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Outlet, useMatch, useNavigate, useSearchParams } from "react-router";
import { useHost } from "@/hooks/useHost";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePeers } from "@/hooks/usePeers";
import { useSessions } from "@/hooks/useSessions";
import { useSidebar } from "@/hooks/useSidebar";
import { useWaiting } from "@/hooks/useWaiting";
import { looseKey } from "@/lib/board";
import { liveEverywhere } from "@/lib/homeSessions";
import { hostOf, sessionHref } from "@/lib/host";
import { publishHeight } from "@/lib/publishHeight";
import { LAST_SESSION_KEY, startSession } from "@/lib/startSession";
import { cn } from "@/lib/utils";
import { NothingOpen } from "./NothingOpen";
import { WorkList } from "./WorkList";

/** How far down the list was: it comes back as it was left, from a phone's terminal and from another page. */
const left = { page: 0, column: 0 };

/** Mojito has just been opened, and nothing has been picked yet. Once only: Home clicked later is Home. */
let starting = true;

/** What the workspace hands the terminal: how to bring the hidden list back. */
export interface WorkspaceContext {
  listHidden: boolean;
  showList: () => void;
}

/**
 * The list of work, and beside it what is open: a live terminal, a ticket. The list is one and the same from
 * one to the next, so moving between agents never leaves the page. Narrower than a desktop it is a page of its
 * own: still mounted under a terminal, so Home is there at once with what was being typed in it.
 */
export function Workspace() {
  const wide = useMediaQuery("(min-width: 1024px)");
  const { visible, show, hide } = useSidebar();
  const home = useMatch("/") !== null;
  const session = useMatch("/session/:id");
  const ticket = useMatch("/ticket/:id");
  const host = hostOf(useHost());
  const [params] = useSearchParams();
  const listHidden = session !== null && !visible;

  const open = session && { host: params.get("host") ? host : null, id: session.params.id ?? "" };
  useStart(home && wide, open);

  const column = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const head = column.current?.querySelector("header");
    if (head) return publishHeight(head, "--list-head");
  }, []);
  // On a phone it is the page's header too, under which a toast starts.
  useLayoutEffect(() => {
    const head = column.current?.querySelector("header");
    if (head && home && !wide) return publishHeight(head, "--top-bar");
  }, [home, wide]);
  useLayoutEffect(() => {
    if (wide) column.current?.scrollTo({ top: left.column });
    else if (home) window.scrollTo({ top: left.page });
  }, [wide, home, listHidden]);
  useLayoutEffect(() => {
    if (!home || wide) return;
    const onScroll = () => void (left.page = window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [home, wide]);

  return (
    <>
      <div
        ref={column}
        data-work-list
        // `data-list-docked` adds `--list-width` to `--dock-width` (index.css).
        data-list-docked={wide && !listHidden ? "" : undefined}
        onScroll={(e) => wide && void (left.column = e.currentTarget.scrollTop)}
        className={cn(
          "flex min-h-dvh flex-col pb-[var(--sab)]",
          "lg:fixed lg:inset-y-0 lg:left-[var(--rail-width)] lg:w-[var(--list-width)] lg:overflow-y-auto lg:overscroll-contain lg:border-r",
          !home && "max-lg:hidden",
          listHidden && "lg:hidden",
        )}
      >
        <WorkList
          session={open ?? undefined}
          ticket={ticket?.params.id}
          wide={wide}
          onHide={session ? hide : undefined}
        />
      </div>
      {home && wide && <NothingOpen />}
      <Outlet context={{ listHidden, showList: show } satisfies WorkspaceContext} />
    </>
  );
}

/**
 * A desktop starts on a live terminal (`startSession`), in place of the empty half. Nothing is typed into it: a
 * terminal takes the keyboard only when it is clicked.
 */
function useStart(empty: boolean, open: { host: string | null; id: string } | null) {
  const navigate = useNavigate();
  const sessions = useSessions();
  const peers = usePeers();
  const waiting = useWaiting();
  const live = useMemo(() => liveEverywhere(sessions.data ?? [], peers.data?.peers ?? []), [sessions.data, peers.data]);
  const settled = !sessions.isPending && !peers.isPending;
  const key = open && looseKey({ id: open.id, host: open.host ?? undefined });
  useEffect(() => {
    if (!key) return;
    try {
      localStorage.setItem(LAST_SESSION_KEY, key);
    } catch {
      // Not remembered: the next start opens only a waiting one.
    }
  }, [key]);
  useEffect(() => {
    if (!starting) return;
    if (!empty) starting = false;
    if (!empty || !settled) return;
    starting = false;
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_SESSION_KEY);
    } catch {
      // As above.
    }
    const first = startSession(waiting, live, last);
    if (first) void navigate(sessionHref(first.host, first.id), { replace: true });
  }, [empty, settled, waiting, live, navigate]);
}
