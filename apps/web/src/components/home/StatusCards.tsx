import { useState, type ReactNode } from "react";
import type { TicketSummary } from "@mojito/shared";
import { StatusBadge } from "@/components/StatusBadge";
import { CAPPED_COLUMNS, TODO_CAP } from "@/lib/board";
import type { StatusColumn } from "@/lib/homeBlocks";
import { cn } from "@/lib/utils";
import { ShowMore } from "./ShowMore";

interface Props {
  column: StatusColumn;
  /** Whether a long column waits behind "Show N more" (`capsTodo`, `CAPPED_COLUMNS`). */
  capped: boolean;
  card: (ticket: TicketSummary) => ReactNode;
}

/** A block's column headings, the sessions' too: one height, so that their lines meet across the block. */
export const COLUMN_HEADING = "h-8 items-center gap-2 border-b pb-2";

/** A project's tickets in one status. Empty, its heading keeps the column's place. */
export function StatusCards({ column, capped, card }: Props) {
  const [opened, setOpened] = useState(false);
  const { status, tickets } = column;
  const shown = capped && CAPPED_COLUMNS.has(status) && !opened ? tickets.slice(0, TODO_CAP) : tickets;
  const more = tickets.length - shown.length;
  return (
    <section aria-label={status} className="flex min-w-0 flex-col gap-2">
      <h4 className={cn("flex", COLUMN_HEADING)}>
        <StatusBadge status={status} />
        <span className="text-xs text-muted-foreground tabular-nums">{tickets.length}</span>
      </h4>
      {shown.length > 0 && <ul className="flex flex-col gap-2">{shown.map(card)}</ul>}
      {more > 0 && <ShowMore count={more} onClick={() => setOpened(true)} />}
    </section>
  );
}
