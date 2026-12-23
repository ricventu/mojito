import { Link } from "react-router";
import { StateBadge } from "@/components/StateBadge";
import { looseKey, type BoardSession } from "@/lib/board";
import { sessionHref } from "@/lib/host";
import { dotSaysState, stateLook } from "@/lib/sessionState";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

interface Props {
  sessions: BoardSession[];
  /** A ticket session's ticket title; "" when unknown. */
  title: (session: BoardSession) => string;
  /** This instance's name while there are others: then each line names its machine. */
  self: string | null;
}

/**
 * A project's active sessions, a compact line each: what they say is in the sessions column. The
 * same sessions as there, so `j` and `k` do not stop on them again (no `data-card-focus`).
 */
export function BlockSessions({ sessions, title, self }: Props) {
  return (
    <ul className="-mx-2 flex flex-col">
      {sessions.map((s) => {
        const quiet = dotSaysState(s);
        const isTicket = s.kind === "ticket" && s.ticket !== null;
        return (
          <li key={looseKey(s)}>
            <Link
              to={sessionHref(s.host ?? null, s.id)}
              className="flex min-w-0 items-start gap-2.5 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:py-2.5"
            >
              <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", stateLook(s).dot)} />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="line-clamp-2 min-w-0 font-medium break-words">
                  {isTicket ? (
                    <>
                      <span className="font-mono">{s.ticket}</span> {title(s)}
                    </>
                  ) : (
                    sessionName(s)
                  )}
                </span>
                {self !== null && <span className="text-xs text-muted-foreground">{s.host ?? self}</span>}
                {quiet ? <span className="sr-only">{stateLook(s).word}</span> : <StateBadge session={s} />}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
