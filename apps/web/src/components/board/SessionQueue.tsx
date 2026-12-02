import { Link } from "react-router";
import type { SessionMeta, SessionState, TicketSummary } from "@mojito/shared";
import { byProject, startedLabel, type SessionQueue as Queue } from "@/lib/board";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";
import { EndedSessions } from "./EndedSessions";

const DOT: Record<SessionState, { label: string; className: string }> = {
  starting: { label: "Starting", className: "bg-info" },
  running: { label: "Running", className: "bg-success" },
  "needs-input": { label: "Needs you", className: "bg-attention" },
  idle: { label: "Idle", className: "bg-muted-foreground/40" },
  ended: { label: "Ended", className: "bg-muted-foreground/40" },
};

/**
 * The desk's Sessions list: every live session of this instance under its project, newest first,
 * then the ended loose ones. Never reordered by state — a session stays where the human last saw
 * it; its state is its dot, and a waiting one is tinted.
 */
export function SessionQueue({ queue, tickets }: { queue: Queue; tickets: TicketSummary[] }) {
  const title = (s: SessionMeta) => (s.ticket ? tickets.find((t) => t.identifier === s.ticket)?.title : undefined);

  return (
    <section aria-labelledby="desk-sessions" className="flex flex-col gap-3">
      <h2 id="desk-sessions" className="flex items-center gap-1.5 px-1 text-sm font-semibold">
        Sessions <span className="font-normal text-muted-foreground tabular-nums">{queue.live.length}</span>
      </h2>
      {queue.live.length === 0 && <p className="px-1 text-xs text-muted-foreground">No live sessions.</p>}
      {byProject(queue.live).map((group) => (
        <section key={group.project ?? ""} aria-label={`Sessions in ${group.project ?? "General"}`}>
          <h3 className="truncate px-2 text-sm font-semibold">{group.project ?? "General"}</h3>
          <ul className="flex flex-col">
            {group.sessions.map((s) => (
              <QueueRow key={s.id} session={s} ticketTitle={title(s)} />
            ))}
          </ul>
        </section>
      ))}
      <EndedSessions ended={queue.ended} label="Ended sessions" compact groupByProject />
    </section>
  );
}

function QueueRow({ session, ticketTitle }: { session: SessionMeta; ticketTitle?: string }) {
  const isTicket = session.kind === "ticket" && session.ticket !== null;
  const primary = isTicket ? session.ticket! : sessionName(session);
  const secondary = ticketTitle ?? startedLabel(session.createdAt);
  const dot = DOT[session.state];
  const waiting = session.state === "needs-input";

  return (
    <li>
      <Link
        to={`/session/${encodeURIComponent(session.id)}`}
        title={dot.label}
        className={cn(
          "flex min-w-0 items-start gap-2.5 rounded-md px-2 py-1.5 outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50",
          waiting && "bg-attention/10 hover:bg-attention/20",
        )}
      >
        <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot.className)} />
        <span className="sr-only">{dot.label}:</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={cn("truncate text-sm font-medium", isTicket && "font-mono")}>{primary}</span>
          <span className="truncate text-xs text-muted-foreground" title={secondary}>
            {secondary}
          </span>
          {waiting && session.alert && <span className="text-xs text-warning">{session.alert}</span>}
        </span>
      </Link>
    </li>
  );
}
