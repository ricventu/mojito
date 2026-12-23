import { Link } from "react-router";
import { StateBadge } from "@/components/StateBadge";
import type { BoardSession } from "@/lib/board";
import { closingTail, rowMessage, sinceLabel } from "@/lib/homeSessions";
import { sessionHref } from "@/lib/host";
import { dotSaysState, stateLook } from "@/lib/sessionState";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

const TONE = { normal: "text-foreground", muted: "text-muted-foreground", alert: "text-warning" };

/** How much of a message fits in two or three lines of a phone, or of the desktop's column. */
const MESSAGE_CHARS = 80;
/** A question asked of the human gets a line more: cut, it may not be answerable. */
const ALERT_CHARS = 120;

/**
 * A live session on Home: one link to its terminal, saying what it is, what claude last told the
 * human (its end: the question) or what it is blocked on, and since when. The state (the dot alone
 * when it says enough) stays on the name's line; in the desktop's column a name wraps instead of being cut.
 */
export function SessionRow({ session, title }: { session: BoardSession; title: string }) {
  const message = rowMessage(session);
  const since = sinceLabel(session);
  const quiet = dotSaysState(session);
  const isTicket = session.kind === "ticket" && session.ticket !== null;
  return (
    <li>
      <Link
        to={sessionHref(session.host ?? null, session.id)}
        data-card-focus=""
        className={cn(
          "grid min-w-0 grid-cols-[0.5rem_minmax(0,1fr)] gap-x-2.5 gap-y-1 rounded-md px-2 py-2 outline-none pointer-coarse:py-2.5 hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          session.state === "needs-input" && "ring-1 ring-attention/70 ring-inset",
        )}
      >
        <span aria-hidden className={cn("mt-1.5 size-2 rounded-full", stateLook(session).dot)} />
        <span className="flex min-w-0 items-start justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-medium lg:break-words lg:whitespace-normal">
            {isTicket ? (
              <>
                <span className="font-mono">{session.ticket}</span>
                {title && <span> {title}</span>}
              </>
            ) : (
              sessionName(session)
            )}
          </span>
          {quiet ? <span className="sr-only">{stateLook(session).word}</span> : <StateBadge session={session} className="shrink-0" />}
        </span>
        {message && (
          // The end of the message always fits; the clamp only guards against a word that will not wrap.
          <span className={cn("col-start-2 line-clamp-4 max-w-[78ch] text-sm break-words", TONE[message.tone])}>
            {closingTail(message.text, message.tone === "alert" ? ALERT_CHARS : MESSAGE_CHARS)}
          </span>
        )}
        {since && <span className="col-start-2 text-xs text-muted-foreground">{since}</span>}
      </Link>
    </li>
  );
}
