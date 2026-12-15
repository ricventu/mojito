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

/** A ticket card with its session wherever it runs (RIC-617). */
export function BoardTicketCard({ ticket, sessions, selected, showStatus = true, onOpen, onDone }: Props) {
  const peers = usePeers().data?.peers ?? [];
  const session = cardSession(sessionForTicket(sessions, ticket.identifier), peers, ticket.identifier);
  return (
    <TicketCard
      ticket={ticket}
      session={session}
      selected={selected}
      showStatus={showStatus}
      onOpen={onOpen}
      onDone={onDone}
    />
  );
}
