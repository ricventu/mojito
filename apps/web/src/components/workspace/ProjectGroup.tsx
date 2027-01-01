import { useState, type ReactNode } from "react";
import { ChevronRight, Plus, SquareTerminal } from "lucide-react";
import type { Command, TicketSummary } from "@mojito/shared";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { CAPPED_STATUSES, TODO_CAP, type BoardSession } from "@/lib/board";
import { cn } from "@/lib/utils";
import type { StatusGroup, WorkGroup } from "@/lib/workList";
import { Disclosure } from "./Disclosure";
import { EndedList } from "./EndedList";
import { ActionsMenu } from "./ProjectActions";
import { ShowMore } from "./ShowMore";

interface Props {
  group: WorkGroup;
  /** Whether a long queue waits behind "Show N more" (`capsTodo`). */
  capped: boolean;
  /** The only project on the page, by the human's pick. */
  alone: boolean;
  folded: boolean;
  onToggleFold: () => void;
  onPick: () => void;
  onRun: (project: string, command: Command) => void;
  session: (session: BoardSession) => ReactNode;
  ticket: (ticket: TicketSummary) => ReactNode;
}

const ROWS = "flex flex-col gap-px";

/**
 * A project and its work: the agents first, then the tickets nobody is on. Its name stays at the top of the
 * list for as long as any of it is on screen. Folded, it still says how much is in it and whether an agent
 * there waits for the human.
 */
export function ProjectGroup({ group, capped, alone, folded, onToggleFold, onPick, onRun, session, ticket }: Props) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  const { project, mapped, live, waiting, count, ended, backlog } = group;
  const name = project ?? "General";
  const [endedOpen, setEndedOpen] = useState(false);
  // A filter looking inside the backlog opens it, and its end closes it: in between it is the human's.
  const [backlogOpen, setBacklogOpen] = useState(group.backlogOpen);
  const [heldOpen, setHeldOpen] = useState(group.backlogOpen);
  if (heldOpen !== group.backlogOpen) {
    setHeldOpen(group.backlogOpen);
    setBacklogOpen(group.backlogOpen);
  }
  const endedCount = ended.reduce((n, m) => n + m.sessions.length, 0);
  const blocked = live.some((s) => s.state === "needs-input");

  return (
    <section aria-label={name} className="px-1.5 pb-4">
      <div className="sticky top-[var(--list-head)] z-[2] flex items-center bg-background py-1 pr-1">
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground pointer-coarse:-ml-1 pointer-coarse:size-10"
          aria-expanded={!folded}
          aria-label={`${folded ? "Unfold" : "Fold"} ${name}`}
          onClick={onToggleFold}
        >
          <ChevronRight className={cn("transition-transform duration-150 motion-reduce:transition-none", !folded && "rotate-90")} />
        </Button>
        <h2 className="min-w-0 pl-1 text-sm font-semibold">
          {project === null ? (
            name
          ) : (
            <button
              type="button"
              aria-pressed={alone}
              title={alone ? "Show every project" : `Show only ${name}`}
              onClick={onPick}
              className="block max-w-full truncate rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-focus pointer-coarse:min-h-10"
            >
              {name}
            </button>
          )}
        </h2>
        {count > 0 && <span className="pl-2 text-xs text-muted-foreground tabular-nums">{count}</span>}
        {folded && blocked && <span role="img" aria-label="Needs you" title="Needs you" className="ml-2 size-2 rounded-full bg-attention" />}
        <span className="ml-auto flex shrink-0 text-muted-foreground">
          {mapped && project !== null ? (
            <>
              <Button variant="ghost" size="icon-sm" aria-label={`New ticket in ${name}`} onClick={() => newTicket(project)}>
                <Plus />
              </Button>
              <ActionsMenu project={project} onRun={onRun} />
            </>
          ) : (
            project === null && (
              <Button variant="ghost" size="icon-sm" aria-label="New session" onClick={() => newSession(null)}>
                <SquareTerminal />
              </Button>
            )
          )}
        </span>
      </div>
      {!folded && (
        <>
          {live.length > 0 && <ul className={cn(ROWS, "max-lg:gap-1.5")}>{live.map(session)}</ul>}
          {waiting.map((w) => (
            <Queue key={w.status} group={w} capped={capped} ticket={ticket} />
          ))}
          {count === 0 && !backlogOpen && <p className="px-2.5 py-1 text-sm text-muted-foreground">Nothing open.</p>}
          {(backlog.length > 0 || endedCount > 0) && (
            <div className="flex flex-wrap gap-x-4 pl-2">
              {backlog.length > 0 && (
                <Disclosure open={backlogOpen} onToggle={() => setBacklogOpen(!backlogOpen)}>{`${backlog.length} in the backlog`}</Disclosure>
              )}
              {endedCount > 0 && <Disclosure open={endedOpen} onToggle={() => setEndedOpen(!endedOpen)}>{`${endedCount} ended`}</Disclosure>}
            </div>
          )}
          {backlogOpen && backlog.length > 0 && <ul aria-label="Backlog" className={ROWS}>{backlog.map(ticket)}</ul>}
          {endedOpen && endedCount > 0 && (
            <div className="px-2.5 pt-1">
              <EndedList machines={ended} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** The tickets in one status. Each says its own by its glyph, so the group needs no heading. */
function Queue({ group, capped, ticket }: { group: StatusGroup; capped: boolean; ticket: Props["ticket"] }) {
  const [opened, setOpened] = useState(false);
  const shown = capped && CAPPED_STATUSES.has(group.status) && !opened ? group.tickets.slice(0, TODO_CAP) : group.tickets;
  const more = group.tickets.length - shown.length;
  return (
    <>
      <ul aria-label={group.status} className={cn(ROWS, "mt-px")}>
        {shown.map(ticket)}
      </ul>
      {more > 0 && (
        <div className="py-0.5 pl-[2.125rem]">
          <ShowMore count={more} what={group.status} onClick={() => setOpened(true)} />
        </div>
      )}
    </>
  );
}
