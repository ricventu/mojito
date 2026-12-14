import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Plus, RotateCw } from "lucide-react";
import type { ScheduleView } from "@mojito/shared";
import { NewActions } from "@/components/NewActions";
import { SidebarToggle } from "@/components/sidebar/SidebarToggle";
import { Button } from "@/components/ui/button";
import { useBackOr } from "@/hooks/useGitGraph";
import { usePeers } from "@/hooks/usePeers";
import { boardHref } from "@/lib/boardReturn";
import { scheduleKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { MoveScheduleSheet } from "./MoveScheduleSheet";
import { ScheduleHost } from "./ScheduleHost";
import { ScheduleSheet } from "./ScheduleSheet";

/** What the page has open over it: one sheet at a time, mounted per opening. */
type Open =
  | { kind: "new" }
  | { kind: "edit"; host: string | null; schedule: ScheduleView }
  | { kind: "move"; host: string | null; schedule: ScheduleView };

/**
 * `/schedules`: every node's schedules, this node first, then each peer through `hostApi` (the
 * relay). Built like the Services page: a band per host with peers, none without.
 */
export function SchedulesPage() {
  const peers = usePeers().data;
  const back = useBackOr();
  const qc = useQueryClient();
  const [open, setOpen] = useState<Open | null>(null);
  // Only a Reload spins it: counting the 30 s polls, it would blink now and then for nothing.
  const [reloading, setReloading] = useState(false);
  const reload = async () => {
    setReloading(true);
    try {
      await qc.refetchQueries({ queryKey: scheduleKeys.all, type: "active" });
    } finally {
      setReloading(false);
    }
  };
  const canMove = (peers?.peers.length ?? 0) > 0;
  const rowActions = {
    onEdit: (host: string | null, schedule: ScheduleView) => setOpen({ kind: "edit", host, schedule }),
    onMove: canMove ? (host: string | null, schedule: ScheduleView) => setOpen({ kind: "move", host, schedule }) : null,
  };

  return (
    // It starts after a docked session sidebar (AppShell), which pays the left inset there.
    <main className="ml-[var(--dock-width)] flex min-h-dvh flex-col pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]">
      <div className="sticky top-0 z-10 border-b bg-background pt-[var(--sat)]">
        <header className="mx-auto flex h-13 w-full max-w-5xl items-center gap-2 px-3">
          <SidebarToggle />
          <Button variant="ghost" size="sm" className="shrink-0" onClick={() => back(boardHref())}>
            <ArrowLeft size={16} /> <span className="max-[480px]:sr-only">Back</span>
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">Schedules</h1>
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
          <Button variant="outline" size="sm" className="shrink-0" aria-label="New schedule" onClick={() => setOpen({ kind: "new" })}>
            <Plus size={16} /> <span className="max-[480px]:sr-only">New schedule</span>
          </Button>
          <NewActions />
        </header>
      </div>
      <div className="mx-auto w-full max-w-5xl min-w-0 flex-1">
        {!peers ? (
          <p className="flex justify-center p-6 text-muted-foreground">
            <Loader2 size={20} className="animate-spin" aria-label="Loading" />
          </p>
        ) : peers.peers.length === 0 ? (
          <ScheduleHost host={null} band={null} online {...rowActions} />
        ) : (
          <>
            <ScheduleHost host={null} band={peers.self} online {...rowActions} />
            {peers.peers.map((p) => (
              <ScheduleHost key={p.name} host={p.name} band={p.name} online={p.online} {...rowActions} />
            ))}
          </>
        )}
      </div>
      {open?.kind === "new" && <ScheduleSheet edit={null} onClose={() => setOpen(null)} />}
      {open?.kind === "edit" && (
        <ScheduleSheet edit={{ host: open.host, schedule: open.schedule }} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "move" && <MoveScheduleSheet from={open.host} schedule={open.schedule} onClose={() => setOpen(null)} />}
    </main>
  );
}
