import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, RotateCw } from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { Button } from "@/components/ui/button";
import { useBackOr } from "@/hooks/useGitGraph";
import { usePeers } from "@/hooks/usePeers";
import { boardHref } from "@/lib/boardReturn";
import { devServerKeys, dockerKeys, machineKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { DockerHost } from "./DockerHost";

/**
 * `/docker` (RIC-637): every instance's load (CPU, memory, disk, network), its containers,
 * grouped by stack, with Start, Stop and Delete, then its dev servers (listening php/node processes) with Open and Stop. Titled "Services".
 * This instance first, then each peer, each through `hostApi` (the relay for a peer).
 */
export function DockerPage() {
  const peers = usePeers().data;
  const back = useBackOr();
  const qc = useQueryClient();
  // Only a Reload spins it: counting the 5 s polls, it would blink all the time.
  const [reloading, setReloading] = useState(false);
  const reload = async () => {
    setReloading(true);
    try {
      await Promise.all([
        qc.refetchQueries({ queryKey: dockerKeys.all, type: "active" }),
        qc.refetchQueries({ queryKey: devServerKeys.all, type: "active" }),
        qc.refetchQueries({ queryKey: machineKeys.all, type: "active" }),
      ]);
    } finally {
      setReloading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar current="services">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-3 pb-2">
          <Button variant="ghost" size="sm" className="shrink-0" onClick={() => back(boardHref())}>
            <ArrowLeft size={16} /> <span className="max-[480px]:sr-only">Back</span>
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">Services</h1>
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0"
            aria-label="Reload"
            disabled={reloading}
            onClick={() => void reload()}
          >
            <RotateCw size={16} className={cn(reloading && "animate-spin")} />
          </Button>
        </div>
      </TopBar>
      <main className="flex-1 pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]">
        <div className="mx-auto w-full max-w-5xl min-w-0">
          {!peers ? (
            <p className="flex justify-center p-6 text-muted-foreground">
              <Loader2 size={20} className="animate-spin" aria-label="Loading" />
            </p>
          ) : peers.peers.length === 0 ? (
            <DockerHost host={null} band={null} peerUrl={null} online />
          ) : (
            <>
              <DockerHost host={null} band={peers.self} peerUrl={null} online />
              {peers.peers.map((p) => (
                <DockerHost key={p.name} host={p.name} band={p.name} peerUrl={p.url} online={p.online} />
              ))}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
