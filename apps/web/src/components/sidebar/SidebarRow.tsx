import { Link } from "react-router";
import { StateBadge } from "@/components/StateBadge";
import type { BoardSession } from "@/lib/board";
import { sessionHref } from "@/lib/host";
import { stateLook } from "@/lib/sessionState";
import { dotSaysState, sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

interface Props {
  session: BoardSession;
  /** A ticket session's ticket title; "" for any other. */
  title: string;
  /** Where it runs; null with one machine. */
  machine: string | null;
  current: boolean;
}

/**
 * The open session: a filled row and a bar on its left edge, in the foreground colour. The fill
 * alone was barely apart from the others (RIC-611), and a hover gave any row the same look; the
 * bar is neutral because a colour in the sidebar means a session's state.
 */
const CURRENT_ROW =
  "bg-accent text-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-foreground";

/**
 * One live session, a link to its terminal. It replaces the history entry: however many sessions
 * one goes through, Back is still where one came from.
 */
export function SidebarRow({ session, title, machine, current }: Props) {
  const isTicket = session.kind === "ticket" && session.ticket !== null;
  const quiet = dotSaysState(session);
  return (
    <li className={cn("relative rounded-md", current && CURRENT_ROW)}>
      <Link
        to={sessionHref(session.host ?? null, session.id)}
        replace
        aria-current={current ? "page" : undefined}
        className="flex min-w-0 items-baseline gap-2.5 rounded-md px-2 py-1.5 outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", stateLook(session).dot)} />
        {/* Names in full, on as many lines as they take: cut, a project's sessions read alike. */}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={cn("text-sm font-medium break-words", isTicket && "font-mono")}>
            {isTicket ? session.ticket : sessionName(session)}
          </span>
          {title && <span className="text-xs break-words text-muted-foreground">{title}</span>}
          {quiet && <span className="sr-only">{stateLook(session).word}</span>}
          {/* The word sits here, not beside the name: a state must not re-wrap the name. */}
          {(machine || !quiet) && (
            <span className="flex min-w-0 items-baseline gap-2">
              {machine && <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{machine}</span>}
              {/* The pill's padding is taken back, so the row keeps its height. */}
              {!quiet && <StateBadge session={session} className="-my-0.5 shrink-0" />}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
