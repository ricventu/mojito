import type { PeerSnapshot, SessionMeta, TicketSummary } from "@mojito/shared";
import { looseKey, type BoardSession } from "@/lib/board";
import { machineName, offlineLine, ticketTitle } from "@/lib/homeSessions";
import { EndedSessions } from "./EndedSessions";
import { SessionRow } from "./SessionRow";

interface Props {
  /** Every live one, here and on online peers (`liveEverywhere`). */
  sessions: BoardSession[];
  /** This instance's ended ones without a ticket card (`endedLoose`). */
  ended: SessionMeta[];
  tickets: TicketSummary[];
  /** This instance's name. */
  self: string;
  peers: PeerSnapshot[];
}

/**
 * Home's first part: what each session is doing and which one waits for the human, before any
 * ticket. No filter touches it, and its order is by project, then creation time, never by state. The ended ones are one tap
 * away: expanded, 45 of them once buried everything below.
 */
export function SessionList({ sessions, ended, tickets, self, peers }: Props) {
  const offline = offlineLine(peers);
  return (
    <section aria-labelledby="home-sessions" className="@container/sessions flex flex-col gap-2">
      <h2 id="home-sessions" className="text-base font-semibold">
        Sessions{" "}
        {sessions.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">{sessions.length}</span>}
      </h2>
      {sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No sessions running.</p>
      ) : (
        <ul className="overflow-hidden rounded-lg border bg-card">
          {sessions.map((s) => (
            <SessionRow
              key={looseKey(s)}
              session={s}
              title={ticketTitle(s, tickets, peers)}
              machine={machineName(s, self, peers)}
            />
          ))}
        </ul>
      )}
      {offline && <p className="text-xs text-muted-foreground">{offline}</p>}
      <EndedSessions ended={ended} />
    </section>
  );
}
