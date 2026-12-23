import { useQuery } from "@tanstack/react-query";
import type { TicketBlocker } from "@mojito/shared";
import { apiFetch } from "@/lib/api";
import { blockCheck, BLOCKERS_TIMEOUT_MS, type BlockCheck } from "@/lib/blockers";

/**
 * The open tickets blocking this one, read live from Linear each time the launch form opens and on
 * each return to the page. Nothing is kept between openings (`gcTime`), and the query runs offline
 * too: paused, it would leave Launch checking for good instead of failing.
 */
export function useBlockers(ticket: string): { check: BlockCheck; retry: () => void } {
  const read = useQuery({
    queryKey: ["ticket-blockers", ticket],
    queryFn: async () => {
      const path = `/api/tickets/${encodeURIComponent(ticket)}/blockers`;
      const answer = await apiFetch<{ blockers: TicketBlocker[] }>(path, { signal: AbortSignal.timeout(BLOCKERS_TIMEOUT_MS) });
      return answer.blockers;
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
    networkMode: "always",
  });
  return { check: blockCheck(read), retry: () => void read.refetch() };
}
