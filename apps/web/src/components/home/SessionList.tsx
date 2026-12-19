import type { PeerSnapshot, TicketSummary } from "@mojito/shared";
import { looseKey, type BoardSession } from "@/lib/board";
import { offlineLine, sessionGroups, ticketTitle } from "@/lib/homeSessions";
import { EndedSessions } from "./EndedSessions";
import { SessionRow } from "./SessionRow";

interface Props {
  /** Every live one, here and on online peers (`liveEverywhere`). */
  sessions: BoardSession[];
  /** The ended ones, here and on online peers (`endedLoose`). */
  ended: BoardSession[];
  tickets: TicketSummary[];
  /** This instance's name. */
  self: string;
  peers: PeerSnapshot[];
}

/**
 * Home's first part: what each session is doing and which one waits for the human, before any
 * ticket. No filter touches it, and its order is by project, then machine, then creation time, never by state. Each
 * project and machine is named once for its sessions: a heading over them, wide a column beside them.
 * The ended ones are one tap away: expanded, 45 of them once buried everything below.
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
        <div className="divide-y overflow-hidden rounded-lg border bg-card">
          {sessionGroups(sessions, self, peers).flatMap(({ project, machines }) =>
            machines.map(({ machine, sessions: own }) => (
              // Wide, the names and the rows share one cell: the names stand in the column the rows
              // leave empty (`SessionRow`), and a group is never shorter than they are.
              <section
                key={`${project ?? ""}/${machine ?? ""}`}
                aria-label={[project ?? "General", machine].filter(Boolean).join(", ")}
                className="@4xl/sessions:grid"
              >
                <div className="pointer-events-none flex min-w-0 items-baseline gap-2 px-3 pt-3 pb-1 @4xl/sessions:z-10 @4xl/sessions:col-start-1 @4xl/sessions:row-start-1 @4xl/sessions:mr-[11.5rem] @4xl/sessions:w-[12.5rem] @4xl/sessions:flex-col @4xl/sessions:gap-1 @4xl/sessions:justify-self-end @4xl/sessions:px-0 @4xl/sessions:py-3">
                  <h3 className="max-w-3/5 shrink-0 truncate text-sm font-semibold @4xl/sessions:line-clamp-2 @4xl/sessions:max-w-full @4xl/sessions:font-normal @4xl/sessions:whitespace-normal">
                    {project ?? "General"}
                  </h3>
                  {machine && <span className="max-w-full min-w-0 truncate text-xs text-muted-foreground">{machine}</span>}
                </div>
                <ul className="flex min-w-0 flex-col @4xl/sessions:col-start-1 @4xl/sessions:row-start-1">
                  {own.map((s) => (
                    <SessionRow key={looseKey(s)} session={s} title={ticketTitle(s, tickets, peers)} />
                  ))}
                </ul>
              </section>
            )),
          )}
        </div>
      )}
      {offline && <p className="text-xs text-muted-foreground">{offline}</p>}
      <EndedSessions ended={ended} self={self} peers={peers} />
    </section>
  );
}
