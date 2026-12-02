import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import type { ScheduleView } from "@mojito/shared";
import { usePeers } from "@/hooks/usePeers";
import { useScheduleList } from "@/hooks/useSchedules";
import { useSessions } from "@/hooks/useSessions";
import { scheduleError } from "@/lib/schedules";
import { cn } from "@/lib/utils";
import { ScheduleRow } from "./ScheduleRow";

interface Props {
  /** A peer's name; null = this node. */
  host: string | null;
  /** The band's name; none without peers (one host, no band). */
  band: string | null;
  online: boolean;
  onEdit: (host: string | null, schedule: ScheduleView) => void;
  /** Null without peers: there is nowhere to move to. */
  onMove: ((host: string | null, schedule: ScheduleView) => void) | null;
}

/**
 * One node's schedules under a band naming it and its time zone, as the Services page's hosts:
 * sticky, uppercase, an offline peer its band alone, dimmed, and never asked. Without peers the
 * zone sits under the header instead.
 */
export function ScheduleHost({ host, band, online, onEdit, onMove }: Props) {
  const list = useScheduleList(host, online);
  // A run's session is linked while the node still lists it: this node's rows, a peer's snapshot.
  const sessions = useSessions().data;
  const peers = usePeers().data;
  const listed = new Set(
    (host === null ? (sessions ?? []) : (peers?.peers.find((p) => p.name === host)?.sessions ?? [])).map((s) => s.id),
  );
  const timeZone = list.data?.timeZone ?? null;

  let body: ReactNode;
  if (!list.data) {
    body = list.error ? (
      <Note>{scheduleError(list.error, host)}</Note>
    ) : (
      <Note>
        <Loader2 size={16} className="animate-spin" aria-label="Loading" />
      </Note>
    );
  } else if (list.data.schedules.length === 0) body = <Note>No schedules</Note>;
  else {
    body = (
      <>
        {list.error && <p className="px-4 pt-2 text-xs text-muted-foreground">{scheduleError(list.error, host)}</p>}
        <ul className="divide-y px-2">
          {list.data.schedules.map((s) => (
            <ScheduleRow
              key={s.id}
              host={host}
              schedule={s}
              timeZone={list.data.timeZone}
              sessionListed={s.lastRun?.sessionId !== undefined && listed.has(s.lastRun.sessionId)}
              onEdit={() => onEdit(host, s)}
              onMove={onMove && (() => onMove(host, s))}
            />
          ))}
        </ul>
      </>
    );
  }

  return (
    <section aria-label={band ? `Schedules on ${band}` : "Schedules"} className="pb-4">
      {band ? (
        <h2
          className={cn(
            "sticky top-[calc(var(--sat)+3.25rem)] z-[5] flex h-9 items-center gap-2 border-y bg-muted px-4 text-xs font-semibold tracking-wide uppercase",
            !online && "text-muted-foreground",
          )}
        >
          <span className="min-w-0 truncate">{band}</span>
          {online ? (
            timeZone && <span className="min-w-0 truncate font-normal tracking-normal text-muted-foreground normal-case">· {timeZone}</span>
          ) : (
            <span className="shrink-0 font-normal tracking-normal normal-case">· offline</span>
          )}
        </h2>
      ) : (
        timeZone && <p className="px-4 pt-3 text-xs text-muted-foreground">Times in {timeZone}</p>
      )}
      {online && body}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">{children}</p>;
}
