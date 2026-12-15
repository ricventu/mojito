import { useState, type ReactNode } from "react";
import type { TicketSummary } from "@mojito/shared";
import { ProjectGroupHeading } from "@/components/board/ProjectGroupHeading";
import { TODO_CAP } from "@/lib/board";

interface Props {
  project: string;
  /** What the group is called aloud: its status and project. */
  label: string;
  tickets: TicketSummary[];
  /** Whether a long group waits behind "Show N more" (`capsTodo`, `CAPPED_COLUMNS`). */
  capped: boolean;
  /** Off with one project picked: its name is lit on the line above. */
  heading: boolean;
  card: (ticket: TicketSummary) => ReactNode;
}

/** One project's tickets inside a status. */
export function TicketGroup({ project, label, tickets, capped, heading, card }: Props) {
  const [opened, setOpened] = useState(false);
  const shown = capped && !opened ? tickets.slice(0, TODO_CAP) : tickets;
  const more = tickets.length - shown.length;
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      {heading && <ProjectGroupHeading project={project} count={tickets.length} />}
      <ul className="flex flex-col gap-2">{shown.map(card)}</ul>
      {more > 0 && (
        <button
          type="button"
          onClick={() => setOpened(true)}
          className="self-start rounded-sm py-0.5 text-xs font-medium text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-10"
        >
          Show {more} more
        </button>
      )}
    </section>
  );
}
