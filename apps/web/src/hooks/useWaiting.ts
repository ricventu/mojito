import { useMemo } from "react";
import { usePeers } from "@/hooks/usePeers";
import { useSessions } from "@/hooks/useSessions";
import { waitingEverywhere, type WaitingSession } from "@/lib/peers";

/** Every session waiting on the human, here and on online peers, the one waiting longest first. */
export function useWaiting(): WaitingSession[] {
  const sessions = useSessions().data;
  const peers = usePeers().data?.peers;
  return useMemo(() => waitingEverywhere(sessions ?? [], peers ?? []), [sessions, peers]);
}
