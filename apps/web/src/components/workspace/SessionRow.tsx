import { useRef, useState, type KeyboardEvent } from "react";
import { Check, CornerDownLeft, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import type { TicketSummary } from "@mojito/shared";
import { StateBadge } from "@/components/StateBadge";
import { StatusGlyph } from "@/components/StatusGlyph";
import { Button } from "@/components/ui/button";
import { canMarkDone, looseKey, type BoardSession } from "@/lib/board";
import { closingTail, rowMessage, sinceLabel } from "@/lib/homeSessions";
import { sessionHref } from "@/lib/host";
import { canReply } from "@/lib/reply";
import { dotSaysState, stateLook } from "@/lib/sessionState";
import { sessionName } from "@/lib/sidebar";
import { slide } from "@/lib/slide";
import { cn } from "@/lib/utils";
import { ReplyField } from "./ReplyField";

const TONE = { normal: "text-foreground", muted: "text-muted-foreground", alert: "text-foreground" };

/**
 * How much of a message a row shows. On a phone a finished turn's is whole: it is read there to be answered
 * there. One at work changes every few seconds and stays short, so the rows below it hardly move.
 */
const CHARS = { wide: { normal: 140, muted: 80, alert: 140 }, narrow: { normal: 300, muted: 80, alert: 300 } };

interface Props {
  session: BoardSession;
  /** Its ticket here, when it is open on Linear: the row is the ticket's too. */
  ticket: TicketSummary | undefined;
  /** A ticket session's ticket title; "" for any other. */
  title: string;
  /** The machine it runs on, this one too; null while there is only one. */
  machine: string | null;
  /** Said where the row stands outside its own project's group. */
  project?: string;
  current: boolean;
  /** From one detail to another: however many one goes through, Back is still where one came from. */
  replace: boolean;
  /** The terminal is beside the list: replying is a button there, a field always there on a phone. */
  wide: boolean;
  onDone: (ticket: TicketSummary) => void;
}

/**
 * An agent at work, and the ticket it is on: what it is, what claude last said or is blocked on, since when.
 * All of the row opens its terminal; a finished turn is answered right here.
 */
export function SessionRow({ session, ticket, title, machine, project, current, replace, wide, onDone }: Props) {
  const [replying, setReplying] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const message = rowMessage(session);
  const since = sinceLabel(session);
  const look = stateLook(session);
  const quiet = dotSaysState(session);
  const isTicket = session.kind === "ticket" && session.ticket !== null;
  const name = isTicket ? session.ticket! : sessionName(session);
  const host = session.host ?? null;
  const href = sessionHref(host, session.id);
  const key = looseKey(session);
  const answerable = canReply(session);
  const blocked = session.state === "needs-input";
  // In Progress is what a ticket with an agent is: only another status is news.
  const status = ticket && ticket.statusName !== "In Progress" ? ticket.statusName : null;
  const done = ticket && canMarkDone(ticket.statusName) ? ticket : null;
  const facts = [project, machine].filter(Boolean).join(" · ");
  const closeReply = () => {
    setReplying(false);
    link.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "r" || e.metaKey || e.ctrlKey || e.altKey || !answerable) return;
    e.preventDefault();
    if (wide) setReplying(true);
    else e.currentTarget.closest("li")?.querySelector("textarea")?.focus();
  };
  const showFacts = facts !== "" || !quiet || status !== null || (wide && answerable && !replying);

  return (
    <li data-answer={answerable || blocked ? key : undefined} className={cn("relative isolate scroll-mt-32 scroll-mb-3 rounded-md pb-1.5 transition-colors duration-150", current ? "bg-selection" : "hover:bg-accent/60")}>
      <Link
        ref={link}
        to={href}
        replace={replace}
        viewTransition={!wide}
        onClick={() => slide("in")}
        onKeyDown={onKeyDown}
        aria-current={current ? "page" : undefined}
        data-card-focus=""
        className="grid min-w-0 scroll-my-24 grid-cols-[0.875rem_minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 px-2.5 pt-2 outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring pointer-coarse:pt-2.5"
      >
        <span aria-hidden className={cn("mt-1.5 size-2 justify-self-center rounded-full transition-colors duration-200", look.dot)} />
        <span className="line-clamp-2 min-w-0 text-sm font-medium break-words">
          {isTicket ? (
            <>
              <span className="font-normal text-muted-foreground tabular-nums">{session.ticket}</span> {title}
            </>
          ) : (
            name
          )}
        </span>
        <span className="pt-px text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums">{since?.replace("since ", "")}</span>
        {quiet && <span className="sr-only">{look.word}</span>}
        {message && (
          <span className={cn("col-span-2 col-start-2 line-clamp-8 max-w-[75ch] text-sm break-words", TONE[message.tone])}>
            {closingTail(message.text, CHARS[wide ? "wide" : "narrow"][message.tone])}
          </span>
        )}
      </Link>
      <div className="flex flex-col gap-1.5 pr-2.5 pl-[2.125rem] empty:hidden">
        {showFacts && (
          <div className={cn("flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground", blocked && "pt-1")}>
            {!quiet && <StateBadge session={session} />}
            {status && (
              <span className="inline-flex items-center gap-1.5">
                <StatusGlyph status={status} className="size-3" /> {status}
              </span>
            )}
            {facts && <span className="min-w-0 truncate">{facts}</span>}
            <span className="relative z-10 ml-auto flex items-center gap-1 empty:hidden">
              {done && (
                <Button variant="ghost" size="xs" className="pointer-coarse:h-10" aria-label={`Mark ${done.identifier} Done`} onClick={() => onDone(done)}>
                  <Check /> Done
                </Button>
              )}
              {wide && answerable && !replying && (
                <Button variant="ghost" size="xs" aria-label={`Reply to ${name}`} aria-keyshortcuts="r" data-reply="" onClick={() => setReplying(true)}>
                  <CornerDownLeft /> Reply
                </Button>
              )}
            </span>
          </div>
        )}
        {answerable && (replying || !wide) && (
          <ReplyField
            host={host}
            sessionId={session.id}
            draftKey={key}
            name={name}
            autoFocus={replying}
            onClose={wide ? closeReply : undefined}
          />
        )}
        {blocked && !wide && (
          <Button asChild variant="outline" className="relative z-10 w-full">
            <Link to={href} viewTransition onClick={() => slide("in")}>
              <SquareTerminal /> Answer in the terminal
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}
