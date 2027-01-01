import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router";
import type { TicketSummary } from "@mojito/shared";
import { PriorityIcon } from "@/components/PriorityIcon";
import { StatusGlyph } from "@/components/StatusGlyph";
import { Button } from "@/components/ui/button";
import { canMarkDone } from "@/lib/board";
import { labelColor } from "@/lib/labels";
import { priorityInfo, ticketPriority } from "@/lib/priority";
import { slide } from "@/lib/slide";
import { ticketHref } from "@/lib/ticketHref";
import { cn } from "@/lib/utils";

interface Props {
  ticket: TicketSummary;
  current: boolean;
  replace: boolean;
  wide: boolean;
  onDone: (ticket: TicketSummary) => void;
}

/** A ticket nobody is on: its status, its name, what it is labelled. The row opens it, to read and to launch. */
export function TicketRow({ ticket, current, replace, wide, onDone }: Props) {
  const priority = ticketPriority(ticket);
  const cut = ticket.title.trimEnd().lastIndexOf(" ") + 1;
  const [head, last] = [ticket.title.slice(0, cut), ticket.title.slice(cut)];
  return (
    <li className={cn("flex scroll-mt-32 scroll-mb-3 items-start rounded-md transition-colors duration-150", current ? "bg-selection" : "hover:bg-accent/60")}>
      <Link
        to={ticketHref(ticket.identifier)}
        replace={replace}
        viewTransition={!wide}
        onClick={() => slide("in")}
        aria-current={current ? "page" : undefined}
        data-card-focus=""
        className="grid min-w-0 flex-1 scroll-my-24 grid-cols-[0.875rem_minmax(0,1fr)] gap-x-2.5 rounded-md px-2.5 py-1.5 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:py-2.5"
      >
        <StatusGlyph status={ticket.statusName} className="mt-[3px]" />
        <span className="line-clamp-2 min-w-0 text-sm break-words">
          <span className="sr-only">{ticket.statusName}: </span>
          <span className="text-muted-foreground tabular-nums">{ticket.identifier}</span> {head}
          {/* The last word holds the mark: alone, it would wrap onto a line of its own. */}
          <span className={cn(last.length <= 20 && "whitespace-nowrap")}>
            {last}
            {/* No mark for No priority: a row says only what was decided. */}
            {priority !== 0 && (
              <span role="img" aria-label={`Priority: ${priorityInfo(priority).name}`} title={priorityInfo(priority).name} className="ml-1.5 inline-flex align-[-1px]">
                <PriorityIcon priority={priority} />
              </span>
            )}
          </span>
        </span>
        {ticket.labels.length > 0 && (
          <span className="col-start-2 flex min-w-0 flex-wrap gap-x-2.5 text-xs leading-5 text-muted-foreground">
            {ticket.labels.map((label) => {
              const color = labelColor(ticket, label);
              return (
                <span key={label} className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                  {color && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-(--label-color)" style={{ "--label-color": color } as CSSProperties} />}
                  <span className="truncate">{label}</span>
                </span>
              );
            })}
          </span>
        )}
      </Link>
      {canMarkDone(ticket.statusName) && (
        <Button
          variant="ghost"
          size="xs"
          className="mt-1 mr-1.5 shrink-0 pointer-coarse:mt-0 pointer-coarse:h-10 text-muted-foreground hover:text-foreground"
          aria-label={`Mark ${ticket.identifier} Done`}
          onClick={() => onDone(ticket)}
        >
          <Check /> Done
        </Button>
      )}
    </li>
  );
}
