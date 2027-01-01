import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useWaiting } from "@/hooks/useWaiting";
import { sessionHref } from "@/lib/host";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

/**
 * The amber pill of a phone's pages but Home, whose list shows them: the sessions waiting on the human, on every
 * machine, opening the one waiting longest. A desktop has the rail's count.
 */
export function WaitingPill({ className }: { className?: string }) {
  const waiting = useWaiting();
  if (waiting.length === 0) return null;
  const { session, host } = waiting[0];
  const first = `${session.ticket ?? sessionName(session)}${host ? ` on ${host}` : ""}`;
  const label = `${waiting.length} ${waiting.length === 1 ? "session" : "sessions"} waiting for a reply; open ${first}`;
  return (
    <Button asChild size="sm" className={cn("shrink-0 bg-attention text-attention-foreground hover:bg-attention/90", className)}>
      <Link to={sessionHref(host, session.id)} aria-label={label} title={`Waiting longest: ${first}`}>
        <span className="tabular-nums">{waiting.length}</span> waiting
      </Link>
    </Button>
  );
}
