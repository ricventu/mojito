import { useLayoutEffect, useMemo, useRef } from "react";
import { PanelLeftClose } from "lucide-react";
import { LoadError } from "@/components/home/notices";
import { Button } from "@/components/ui/button";
import { usePeers } from "@/hooks/usePeers";
import { useSessions } from "@/hooks/useSessions";
import { useTickets } from "@/hooks/useTickets";
import { looseKey } from "@/lib/board";
import { liveEverywhere, offlineLine, sessionGroups, ticketTitle } from "@/lib/homeSessions";
import { isCurrent, type CurrentSession } from "@/lib/sidebar";
import { SessionGroups } from "./SessionGroups";
import { SessionRow } from "./SessionRow";

interface Props {
  /** The session on screen, highlighted: the terminal's page only. */
  current?: CurrentSession;
  /** Given, the column can be hidden: beside a terminal, which may want the width. */
  onHide?: () => void;
}

/** How far down the column was: each page mounts its own, and the list must not jump from one to the other. */
let scrolled = 0;

/**
 * Every active session, whatever its project: what each is doing and which one waits for the human.
 * The same column on Home and beside a terminal, so opening a session leaves the list where it was.
 * No filter touches it, and its order is by project, then machine, then creation time, never by
 * state. On the desktop it is fixed down the left edge, and there even when empty, so the page never
 * shifts; narrower it is the first part of Home, and a terminal has none.
 */
export function SessionSidebar({ current, onHide }: Props) {
  const sessions = useSessions();
  const tickets = useTickets().data?.tickets ?? [];
  const answer = usePeers().data;
  const peers = useMemo(() => answer?.peers ?? [], [answer]);
  const live = useMemo(() => liveEverywhere(sessions.data ?? [], peers), [sessions.data, peers]);
  const offline = offlineLine(peers);
  const loading = sessions.data === undefined;
  // This instance's never loaded. The peers' are still known, and one of them may be waiting.
  const failed = loading && sessions.error !== null;

  const column = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (column.current) column.current.scrollTop = scrolled;
  }, []);

  return (
    // `data-sidebar-docked` sets `--dock-width` from `lg` (index.css), which must stay equal to `lg:w-72`.
    <section
      ref={column}
      onScroll={(e) => void (scrolled = e.currentTarget.scrollTop)}
      aria-labelledby="active-sessions"
      data-sidebar-docked
      className="flex flex-col gap-2 lg:fixed lg:top-[var(--top-bar)] lg:bottom-0 lg:left-0 lg:z-20 lg:w-72 lg:gap-0 lg:overflow-y-auto lg:border-r lg:bg-background lg:pb-[var(--sab)] lg:pl-[var(--sal)]"
    >
      <div className="flex items-center gap-2 lg:sticky lg:top-0 lg:z-[1] lg:min-h-12 lg:border-b lg:bg-background lg:pr-2 lg:pl-4">
        <h2 id="active-sessions" className="min-w-0 flex-1 truncate text-base font-semibold">
          Active sessions{" "}
          {!loading && live.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">{live.length}</span>}
        </h2>
        {onHide && (
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Hide sessions" onClick={onHide}>
            <PanelLeftClose size={16} />
          </Button>
        )}
      </div>
      {failed && (
        <div className="lg:p-4">
          <LoadError
            what={live.length > 0 ? `The sessions on ${answer?.self ?? "this machine"}` : "The sessions"}
            error={sessions.error}
            onRetry={() => void sessions.refetch()}
          />
        </div>
      )}
      {(loading && !failed) || (!loading && live.length === 0) ? (
        <p className="text-sm text-muted-foreground lg:p-4">{loading ? "Loading…" : "No sessions running."}</p>
      ) : live.length > 0 ? (
        <div className="divide-y px-2 max-lg:rounded-lg max-lg:border max-lg:bg-card">
          <SessionGroups
            groups={sessionGroups(live, answer?.self ?? "", peers)}
            row={(s) => (
              <SessionRow
                key={looseKey(s)}
                session={s}
                title={ticketTitle(s, tickets, peers)}
                current={isCurrent(current, s.host ?? null, s.id)}
                replace={current !== undefined}
              />
            )}
          />
        </div>
      ) : null}
      {offline && <p className="text-xs text-muted-foreground lg:mt-auto lg:border-t lg:px-4 lg:py-3">{offline}</p>}
    </section>
  );
}
