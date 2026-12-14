import { SquareTerminal, TicketPlus } from "lucide-react";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  /** The page's project, preselected in both sheets (the ticket sheet keeps it only if this instance maps it). */
  project?: string | null;
  /** The page's host, a peer's name, preselected in the New session sheet; null is this instance. */
  host?: string | null;
  className?: string;
}

/**
 * New ticket and New session as two icon buttons, for a page header: every page offers both, so
 * neither is ever more than a tap away. The board has its own labelled pair, the sidebar too.
 */
export function NewActions({ project = null, host = null, className }: Props) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn("shrink-0", className)}
        aria-label="New ticket"
        onClick={() => newTicket(project)}
      >
        <TicketPlus size={16} />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn("shrink-0", className)}
        aria-label="New session"
        onClick={() => newSession(project, host)}
      >
        <SquareTerminal size={16} />
      </Button>
    </>
  );
}
