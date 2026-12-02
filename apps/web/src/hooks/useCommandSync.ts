import { useQueries, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { apiFetch, apiJson } from "@/lib/api";
import { peerCommands } from "@/lib/commandForm";
import { compareCommands, syncError, type HostCommands, type HostWrite, type SyncRow } from "@/lib/commandSync";
import { hostApi } from "@/lib/host";
import { commandKeys, qk } from "@/lib/queryKeys";

/** Every node's commands side by side: this node first, then each peer in configuration order. */
export function useHostCommands(): { hosts: HostCommands[]; rows: SyncRow[]; loading: boolean } {
  const peers = usePeers();
  const projects = useProjects();
  const peerList = peers.data?.peers ?? [];
  // Self first, then the peers; an offline peer is never asked.
  const targets: (string | null)[] = [null, ...peerList.map((p) => p.name)];
  const online = (host: string | null) => host === null || (peerList.find((p) => p.name === host)?.online ?? false);

  const results = useQueries({
    queries: targets.map((host) => ({
      queryKey: commandKeys.list(host),
      queryFn: () => apiFetch<unknown>(hostApi(host, "/api/commands")).then(peerCommands),
      enabled: online(host),
      retry: false,
    })),
  });

  const hosts: HostCommands[] = targets.map((host, i) => {
    const peer = host === null ? null : peerList.find((p) => p.name === host);
    return {
      host,
      name: host ?? peers.data?.self ?? "This node",
      online: online(host),
      projects: peer ? peer.projects : (projects.data ?? []).map((p) => p.name),
      // A failed read is not compared: its last good list may no longer be what the host holds.
      commands: results[i]?.isError ? null : (results[i]?.data ?? null),
    };
  });
  const rows = compareCommands(hosts);
  const loading = peers.isPending || projects.isPending || results.some((r) => r.isPending && r.fetchStatus !== "idle");
  return { hosts, rows, loading };
}

/**
 * Applies the writes, one request per host in parallel: a toast per refusal (a stale expectation is a
 * 409 naming the command), one for the all-clear. Always re-reads, since a part may have landed.
 * Answers whether every write landed; nothing to write is a no-op.
 */
export function useSyncCommands(): (writes: HostWrite[]) => Promise<boolean> {
  const qc = useQueryClient();
  return async (writes) => {
    if (writes.length === 0) return true;
    const settled = await Promise.allSettled(writes.map((w) => apiJson<unknown>(hostApi(w.host, "/api/commands/sync"), "POST", w.body)));
    let failed = 0;
    settled.forEach((r, i) => {
      if (r.status === "fulfilled") return;
      failed++;
      const w = writes[i]!;
      toast.error(`${w.name}: ${syncError(r.reason, w.host)}`);
    });
    if (failed === 0) toast.success(`Synced ${writes.length} node${writes.length === 1 ? "" : "s"}`);
    await Promise.all([qc.invalidateQueries({ queryKey: commandKeys.all }), qc.invalidateQueries({ queryKey: qk.settings })]);
    return failed === 0;
  };
}
