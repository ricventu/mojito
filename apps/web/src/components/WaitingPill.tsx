import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useWaiting } from "@/hooks/useWaiting";
import { sessionHref } from "@/lib/host";
import { othersWaiting } from "@/lib/peers";
import { sessionName, type CurrentSession } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

/**
 * The amber pill of every page but Home (whose list shows them): the sessions waiting on the human,
 * on every machine, opening the one waiting longest. Over a terminal, `except` is the session on screen:
 * left out, and its entry replaced, as by a sidebar pick (Back is where one came from).
 */
export function WaitingPill({ except, className }: { except?: CurrentSession; className?: string }) {
  const all = useWaiting();
  const waiting = except ? othersWaiting(all, except) : all;
  if (waiting.length === 0) return null;
  const { session, host } = waiting[0];
  const first = `${session.ticket ?? sessionName(session)}${host ? ` on ${host}` : ""}`;
  const label = `${waiting.length} ${waiting.length === 1 ? "session" : "sessions"} waiting for a reply; open ${first}`;
  return (
    <Button asChild size="sm" className={cn("shrink-0 bg-attention text-attention-foreground hover:bg-attention/90", className)}>
      <Link to={sessionHref(host, session.id)} replace={except !== undefined} aria-label={label} title={`Waiting longest: ${first}`}>
        <span className="tabular-nums">{waiting.length}</span> waiting
      </Link>
    </Button>
  );
}
