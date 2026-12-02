import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Square } from "lucide-react";
import type { DevServer } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { useStopDevServer } from "@/hooks/useDevServers";
import { startedLabel } from "@/lib/board";
import { confirmTap } from "@/lib/confirmTap";
import { openTargets, portText, portUrl, type OpenContext } from "@/lib/devServers";
import { cn } from "@/lib/utils";

/** How long Stop waits for its confirming second tap. */
const CONFIRM_MS = 4000;

interface Props {
  host: string | null;
  server: DevServer;
  open: OpenContext;
}

/**
 * One dev server: its folder, runtime, age and command, its ports (each a link when this client can
 * reach it), Open on the first, and Stop — two taps, since nothing here can start it again.
 */
export function DevServerRow({ host, server: s, open }: Props) {
  const stop = useStopDevServer(host);
  /** When Stop was armed; null = not armed. */
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const confirming = armedAt !== null;
  const label = `${s.runtime} ${portText(s.ports[0])}`;
  const first = openTargets(s, open)[0];

  useEffect(() => {
    if (armedAt === null) return;
    const timer = setTimeout(() => setArmedAt(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [armedAt]);

  const tap = () => {
    const now = Date.now();
    const what = confirmTap(armedAt, now);
    if (what === "arm") return setArmedAt(now);
    if (what === "ignore") return;
    setArmedAt(null);
    stop.mutate({ pid: s.pid, label });
  };

  return (
    <li className="flex items-center gap-2 py-2 pr-1 pl-3">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-success" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* The folder's end is what tells two worktrees apart: cut it at the start. */}
        <span className="truncate text-left text-sm font-medium [direction:rtl]" title={s.cwd ?? s.command}>
          <bdi>{s.cwd ?? s.command}</bdi>
        </span>
        <span className="truncate text-xs text-muted-foreground" title={s.command}>
          {s.runtime} · since {startedLabel(s.startedAt)}
          {s.pids.length > 1 && ` · ${s.pids.length} processes`}
          <span className="max-sm:hidden"> · {s.command}</span>
        </span>
        <span className="flex flex-wrap gap-1">
          {s.ports.map((p) => {
            const url = portUrl(p, open);
            const chip = "rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums";
            return url ? (
              <a key={`${p.address}/${p.port}`} href={url} target="_blank" rel="noreferrer" className={cn(chip, "underline-offset-2 hover:underline")}>
                {portText(p)}
              </a>
            ) : (
              <span key={`${p.address}/${p.port}`} className={chip} title="Listens on loopback only: not reachable from this device">
                {portText(p)}
              </span>
            );
          })}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {first && (
          <Button asChild variant="ghost" size="sm" className="max-sm:size-9 max-sm:px-0">
            <a href={first} target="_blank" rel="noreferrer" aria-label={`Open ${label}`} title={first}>
              <ExternalLink size={16} />
              <span className="max-sm:sr-only">Open</span>
            </a>
          </Button>
        )}
        <Button
          variant={confirming ? "destructive" : "ghost"}
          size="sm"
          className={cn(!confirming && "max-sm:size-9 max-sm:px-0")}
          aria-label={confirming ? `Confirm stop ${label}` : `Stop ${label}`}
          title={`Stop ${label}`}
          disabled={stop.isPending}
          onClick={tap}
        >
          {stop.isPending ? <Loader2 size={16} className="animate-spin" /> : <Square size={16} />}
          <span className={cn(!confirming && "max-sm:sr-only")}>{confirming ? "Stop?" : "Stop"}</span>
        </Button>
      </div>
    </li>
  );
}
