import { Link } from "react-router";
import { StateBadge } from "@/components/StateBadge";
import type { BoardSession } from "@/lib/board";
import { closingTail, rowMessage, sinceLabel } from "@/lib/homeSessions";
import { sessionHref } from "@/lib/host";
import { dotSaysState, stateLook } from "@/lib/sessionState";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

const TONE = { normal: "text-foreground", muted: "text-muted-foreground", alert: "text-warning" };

/** How much of a message fits in two lines: beside the other columns, and on a phone's whole width. */
const WIDE_CHARS = 140;
const NARROW_CHARS = 80;
/** A question asked of the human gets a third line there: cut, it may not be answerable. */
const NARROW_ALERT_CHARS = 120;

/**
 * A live session on Home: one link to its terminal, saying what it is, what claude last told the
 * human (its end: the question) or what it is blocked on, and whose move it is. Wide, those are
 * columns, the third left empty for the project and machine its group names once (`SessionList`);
 * narrower they stack, the state (the dot alone when it says enough) staying on the name's line.
 */
export function SessionRow({ session, title }: { session: BoardSession; title: string }) {
  const message = rowMessage(session);
  const since = sinceLabel(session);
  const quiet = dotSaysState(session);
  const isTicket = session.kind === "ticket" && session.ticket !== null;
  return (
    <li className="flex last:grow">
      <Link
        to={sessionHref(session.host ?? null, session.id)}
        data-card-focus=""
        className={cn(
          "grid min-w-0 flex-1 content-start grid-cols-[0.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-3 outline-none hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          "@4xl/sessions:grid-cols-[0.5rem_minmax(0,1fr)_12.5rem_9.5rem] @4xl/sessions:gap-x-4 @4xl/sessions:px-4",
          session.state === "needs-input" && "ring-1 ring-attention/70 ring-inset",
        )}
      >
        <span aria-hidden className={cn("mt-1.5 size-2 rounded-full", stateLook(session).dot)} />
        {/* One line on a phone; from `@4xl` each takes a cell of its own. */}
        <span className="flex min-w-0 items-center justify-between gap-3 @4xl/sessions:contents">
          <span className="min-w-0 truncate text-sm font-medium @4xl/sessions:col-start-2 @4xl/sessions:row-start-1">
            {isTicket ? (
              <>
                <span className="font-mono">{session.ticket}</span>
                {title && <span> {title}</span>}
              </>
            ) : (
              sessionName(session)
            )}
          </span>
          {quiet ? (
            <span className="sr-only">{stateLook(session).word}</span>
          ) : (
            <StateBadge session={session} className="shrink-0 @4xl/sessions:col-start-4 @4xl/sessions:row-start-1 @4xl/sessions:justify-self-start @4xl/sessions:text-sm" />
          )}
        </span>
        {message && (
          // The end of the message always fits; the clamp only guards against a word that will not wrap.
          <span className={cn("col-start-2 line-clamp-3 max-w-[78ch] text-sm break-words @4xl/sessions:row-start-2", TONE[message.tone])}>
            <span className="@4xl/sessions:hidden">{closingTail(message.text, message.tone === "alert" ? NARROW_ALERT_CHARS : NARROW_CHARS)}</span>
            <span className="hidden @4xl/sessions:inline">{closingTail(message.text, WIDE_CHARS)}</span>
          </span>
        )}
        {since && (
          <span
            className={cn(
              "col-start-2 text-xs text-muted-foreground @4xl/sessions:col-start-4",
              quiet ? "@4xl/sessions:row-start-1 @4xl/sessions:self-center" : "@4xl/sessions:row-start-2",
            )}
          >
            {since}
          </span>
        )}
      </Link>
    </li>
  );
}
