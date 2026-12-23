import type { PeerSnapshot, TicketSummary } from "@mojito/shared";
import { SessionGroups } from "@/components/sidebar/SessionGroups";
import { looseKey, type BoardSession } from "@/lib/board";
import { offlineLine, sessionGroups, ticketTitle } from "@/lib/homeSessions";
import { LoadError } from "./notices";
import { SessionRow } from "./SessionRow";

interface Props {
  /** Every live one, here and on online peers (`liveEverywhere`). */
  sessions: BoardSession[];
  tickets: TicketSummary[];
  /** This instance's name. */
  self: string;
  peers: PeerSnapshot[];
  loading: boolean;
  /** Set when the sessions never loaded. */
  error: unknown;
  onRetry: () => void;
}

/**
 * Every active session, whatever its project: what each is doing and which one waits for the human.
 * No filter touches it, and its order is by project, then machine, then creation time, never by
 * state. On the desktop it is a fixed column down the left edge, always in view and always there
 * (empty it says so, so the page never shifts), in the place and width of the terminal's sidebar:
 * opening a session leaves the list where it was. Narrower it is the first part of the page.
 */
export function SessionList({ sessions, tickets, self, peers, loading, error, onRetry }: Props) {
  const offline = offlineLine(peers);
  return (
    // `data-sidebar-docked` sets `--dock-width` from `lg` (index.css), which must stay equal to `lg:w-72`.
    <section
      data-sidebar-docked
      aria-labelledby="home-sessions"
      className="flex flex-col gap-2 lg:fixed lg:top-[var(--top-bar)] lg:bottom-0 lg:left-0 lg:w-72 lg:gap-0 lg:overflow-y-auto lg:border-r lg:pb-[var(--sab)] lg:pl-[var(--sal)]"
    >
      <h2 id="home-sessions" className="text-base font-semibold lg:sticky lg:top-0 lg:z-[1] lg:border-b lg:bg-background lg:px-4 lg:py-2.5">
        Active sessions{" "}
        {sessions.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">{sessions.length}</span>}
      </h2>
      {error ? (
        <div className="lg:p-4">
          <LoadError what="The sessions" error={error} onRetry={onRetry} />
        </div>
      ) : loading || sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground lg:p-4">{loading ? "Loading…" : "No sessions running."}</p>
      ) : (
        <div className="divide-y px-2 max-lg:rounded-lg max-lg:border max-lg:bg-card">
          <SessionGroups
            groups={sessionGroups(sessions, self, peers)}
            row={(s) => <SessionRow key={looseKey(s)} session={s} title={ticketTitle(s, tickets, peers)} />}
          />
        </div>
      )}
      {offline && <p className="text-xs text-muted-foreground lg:mt-auto lg:border-t lg:px-4 lg:py-3">{offline}</p>}
    </section>
  );
}
