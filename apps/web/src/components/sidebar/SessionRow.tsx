import { Link } from "react-router";
import { StateBadge } from "@/components/StateBadge";
import type { BoardSession } from "@/lib/board";
import { closingTail, rowMessage, sinceLabel } from "@/lib/homeSessions";
import { sessionHref } from "@/lib/host";
import { dotSaysState, stateLook } from "@/lib/sessionState";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

const TONE = { normal: "text-foreground", muted: "text-muted-foreground", alert: "text-warning" };

/**
 * How much of a message a row shows, by its tone. A finished turn's is read to know what claude wants:
 * four lines of a phone, enough for a question and what it is about. One at work changes every few
 * seconds and stays short, so the rows below it hardly move. A question asked of the human is in between.
 */
const CHARS = { normal: 200, muted: 80, alert: 120 };

/**
 * The open session: a filled row and a bar on its left edge, in the foreground colour. The fill
 * alone was barely apart from the others (RIC-611), and a hover gave any row the same look; the
 * bar is neutral because a colour in the sidebar means a session's state.
 */
const CURRENT_ROW =
  "bg-accent text-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-foreground";

interface Props {
  session: BoardSession;
  /** A ticket session's ticket title; "" for any other. */
  title: string;
  /** Its terminal is on screen. */
  current: boolean;
  /** From one terminal to another: however many one goes through, Back is still where one came from. */
  replace: boolean;
}

/**
 * A live session in the sidebar: one link to its terminal, saying what it is, what claude last told the
 * human (its end: the question) or what it is blocked on, and since when. The state (the dot alone
 * when it says enough) stays on the name's line; a name takes two lines at most on a phone, as many as it needs in the desktop's column.
 */
export function SessionRow({ session, title, current, replace }: Props) {
  const message = rowMessage(session);
  const since = sinceLabel(session);
  const quiet = dotSaysState(session);
  const isTicket = session.kind === "ticket" && session.ticket !== null;
  return (
    <li className={cn("relative rounded-md", current && CURRENT_ROW)}>
      <Link
        to={sessionHref(session.host ?? null, session.id)}
        replace={replace}
        aria-current={current ? "page" : undefined}
        data-card-focus=""
        className={cn(
          "grid min-w-0 grid-cols-[0.5rem_minmax(0,1fr)] gap-x-2.5 gap-y-1 rounded-md px-2 py-2 outline-none pointer-coarse:py-2.5 hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          session.state === "needs-input" && "ring-1 ring-attention/70 ring-inset",
        )}
      >
        <span aria-hidden className={cn("mt-1.5 size-2 rounded-full", stateLook(session).dot)} />
        <span className="flex min-w-0 items-baseline justify-between gap-2">
          <span className="line-clamp-2 min-w-0 text-sm font-medium break-words lg:line-clamp-none">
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
          <span className={cn("col-start-2 line-clamp-8 max-w-[78ch] text-sm break-words", TONE[message.tone])}>
            {closingTail(message.text, CHARS[message.tone])}
          </span>
        )}
        {since && <span className="col-start-2 text-xs text-muted-foreground">{since}</span>}
      </Link>
    </li>
  );
}
