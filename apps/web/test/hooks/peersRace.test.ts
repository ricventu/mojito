import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PeersAnswer, PeerSnapshot, SessionMeta } from "@mojito/shared";
import { applyEvent } from "@/hooks/useEvents";
import { qk } from "@/lib/queryKeys";

const gone = { id: "mj-a", state: "ended" } as SessionMeta;
const mac = (ended?: SessionMeta[]): PeerSnapshot => ({
  name: "mac",
  url: "https://mac.t.ts.net",
  online: true,
  sessions: [],
  projects: [],
  ticketTitles: {},
  ...(ended ? { ended } : {}),
});
const answer = (ended: SessionMeta[]): PeersAnswer => ({ self: "box", peers: [mac(ended)] });

/** `qk.peers` observed as the app does, each read answered by hand, in the order they are made. */
function observed(initial?: PeersAnswer) {
  const qc = new QueryClient();
  if (initial) qc.setQueryData(qk.peers, initial);
  const reads: ((a: PeersAnswer) => void)[] = [];
  const observer = new QueryObserver<PeersAnswer>(qc, {
    queryKey: qk.peers,
    queryFn: () => new Promise((resolve) => void reads.push(resolve)),
  });
  stop = observer.subscribe(() => {});
  return { qc, reads, ended: () => qc.getQueryData<PeersAnswer>(qk.peers)?.peers[0].ended };
}
let stop = () => {};
afterEach(() => stop());

describe("a peer's ended sessions that change while /api/peers is being read", () => {
  for (const [what, initial] of [
    ["a refetch", answer([])],
    ["the first read", undefined],
  ] as const) {
    it(`${what} answered before the change is read again: no later event would correct it`, async () => {
      const { qc, reads, ended } = observed(initial);
      await vi.waitFor(() => expect(reads).toHaveLength(1));
      applyEvent(qc, { type: "peers.updated", peer: mac([gone]) });
      reads[0](answer([]));
      await vi.waitFor(() => expect(reads).toHaveLength(2));
      reads[1](answer([gone]));
      await vi.waitFor(() => expect(qc.isFetching()).toBe(0));
      expect(ended()).toEqual([gone]);
    });
  }

  it("an event without them, or with no read in flight, reads nothing more", async () => {
    const { qc, reads, ended } = observed(answer([gone]));
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    applyEvent(qc, { type: "peers.updated", peer: mac() });
    reads[0](answer([gone]));
    await vi.waitFor(() => expect(qc.isFetching()).toBe(0));
    applyEvent(qc, { type: "peers.updated", peer: mac([]) });
    expect(ended()).toEqual([]);
    await new Promise((r) => setTimeout(r, 10));
    expect(reads).toHaveLength(1);
  });
});
