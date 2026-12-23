import { useState, type ReactNode } from "react";
import type { Command, TicketSummary } from "@mojito/shared";
import type { BoardSession } from "@/lib/board";
import { columnsAsList, type HomeBlock } from "@/lib/homeBlocks";
import { cn } from "@/lib/utils";
import { BlockHeading } from "./BlockHeading";
import { BlockSessions } from "./BlockSessions";
import { Disclosure } from "./Disclosure";
import { EndedList } from "./EndedList";
import { COLUMN_HEADING, StatusCards } from "./StatusCards";

interface Props {
  block: HomeBlock;
  alone: boolean;
  capped: boolean;
  /** Whether to say that it has no active ticket: alone on the page, a bare line would read as a fault. */
  saysNothingOpen: boolean;
  folded: boolean;
  /** A ticket session's ticket title; "" when unknown. */
  title: (session: BoardSession) => string;
  /** This instance's name while there are others, else null. */
  self: string | null;
  onToggleFold: () => void;
  onPick: () => void;
  onRun: (project: string, command: Command) => void;
  card: (showStatus: boolean) => (ticket: TicketSummary) => ReactNode;
}

/**
 * All there is of one project: its active sessions, its ended ones, its tickets by status and its
 * backlog. Wide, the sessions stand in a first column and the status columns beside it, lined up
 * from one project to the next; narrower the sessions go on top, and on a phone the statuses too are
 * one under the other, what is closest to done first. With no active ticket it is one line, which
 * opens the ended sessions and the backlog.
 */
export function ProjectBlock({ block, alone, capped, saysNothingOpen, folded, title, self, onToggleFold, onPick, onRun, card }: Props) {
  const { project, live, ended, columns, backlog } = block;
  const [endedOpen, setEndedOpen] = useState(false);
  // A filter looking inside the backlog opens it, and its end closes it: in between it is the human's.
  const [backlogOpen, setBacklogOpen] = useState(block.backlogOpen);
  const [heldOpen, setHeldOpen] = useState(block.backlogOpen);
  if (heldOpen !== block.backlogOpen) {
    setHeldOpen(block.backlogOpen);
    setBacklogOpen(block.backlogOpen);
  }

  const oneLine = columns.length === 0;
  const foldable = !oneLine || live.length > 0;
  const shut = foldable && folded;
  const endedCount = ended.reduce((n, m) => n + m.sessions.length, 0);

  const sessions = live.length > 0 && <BlockSessions sessions={live} title={title} self={self} />;
  const endedToggle = endedCount > 0 && (
    <Disclosure open={endedOpen} onToggle={() => setEndedOpen(!endedOpen)}>{`${endedCount} ended`}</Disclosure>
  );
  const endedRows = endedCount > 0 && endedOpen && (
    <div className="max-w-2xl">
      <EndedList machines={ended} />
    </div>
  );
  const backlogToggle = backlog.length > 0 && (
    <Disclosure open={backlogOpen} onToggle={() => setBacklogOpen(!backlogOpen)}>{`${backlog.length} in the backlog`}</Disclosure>
  );
  const backlogCards = backlog.length > 0 && backlogOpen && (
    <ul aria-label="Backlog" className="grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-2">
      {backlog.map(card(false))}
    </ul>
  );
  // "Other" gathers several statuses: there the card still says which.
  const status = (c: (typeof columns)[number]) => (
    <StatusCards key={c.status} column={c} capped={capped} card={card(c.status === "Other")} />
  );

  return (
    <section aria-label={project ?? "General"} className="@container/block">
      <BlockHeading
        block={block}
        alone={alone}
        foldable={foldable}
        folded={shut}
        onToggleFold={onToggleFold}
        onPick={onPick}
        onRun={onRun}
      >
        {oneLine && !shut && (
          <>
            {endedToggle}
            {backlogToggle}
          </>
        )}
      </BlockHeading>
      {shut ? null : oneLine ? (
        (sessions || endedRows || backlogCards || saysNothingOpen) && (
          <div className="flex flex-col gap-3 pb-5">
            {sessions}
            {saysNothingOpen && <p className="text-sm text-muted-foreground">No active tickets in {project}.</p>}
            {endedRows}
            {backlogCards}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-4 pt-1 pb-5 @[60rem]/block:grid @[60rem]/block:grid-cols-[15rem_minmax(0,1fr)] @[60rem]/block:gap-x-6">
          {/* A box of its own from `@3xl`; on a phone its two parts go to the two ends of the list. */}
          <div
            className={cn(
              "contents @3xl/block:flex @3xl/block:min-w-0 @3xl/block:flex-col @3xl/block:gap-2",
              live.length + endedCount === 0 && "@3xl/block:hidden @[60rem]/block:flex",
            )}
          >
            <h4 className={cn("hidden text-sm font-medium @[60rem]/block:flex", COLUMN_HEADING)}>
              Sessions <span className="text-xs font-normal text-muted-foreground tabular-nums">{live.length}</span>
            </h4>
            {sessions}
            {endedToggle && (
              <div className="order-last flex min-w-0 flex-col gap-2 @3xl/block:order-none">
                {endedToggle}
                {endedRows}
              </div>
            )}
          </div>
          {/* Both are rendered and CSS picks one by the block's width: nothing to measure, nothing jumps. */}
          <div className="flex min-w-0 flex-col gap-6 @3xl/block:hidden">{columnsAsList(columns).map(status)}</div>
          <div
            className="hidden min-w-0 items-start gap-4 @3xl/block:grid"
            style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
          >
            {columns.map(status)}
          </div>
          {backlogToggle && (
            <div className="flex min-w-0 flex-col gap-2 @[60rem]/block:col-span-2">
              {backlogToggle}
              {backlogCards}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
