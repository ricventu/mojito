import type { SessionMeta, TicketSummary } from "@mojito/shared";
import { usePeers } from "@/hooks/usePeers";
import { sessionForTicket } from "@/lib/board";
import { cardSession } from "@/lib/peers";
import { TicketCard } from "./TicketCard";

interface Props {
  ticket: TicketSummary;
  sessions: SessionMeta[];
  selected: boolean;
  showStatus?: boolean;
  onOpen: (ticket: TicketSummary) => void;
  onDone: (ticket: TicketSummary) => void;
}

/** A ticket card with its session wherever it runs, and the host to name (RIC-617): the list's and the desk's. */
export function BoardTicketCard({ ticket, sessions, selected, showStatus = true, onOpen, onDone }: Props) {
  const peers = usePeers().data;
  const shown = cardSession(sessionForTicket(sessions, ticket.identifier), peers?.peers ?? [], peers?.self, ticket.identifier);
  return (
    <TicketCard
      ticket={ticket}
      session={shown?.session ?? null}
      host={shown?.host ?? null}
      selected={selected}
      showStatus={showStatus}
      onOpen={onOpen}
      onDone={onDone}
    />
  );
}
