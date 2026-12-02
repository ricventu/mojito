import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type { SchedulesAnswer, ScheduleView } from "@mojito/shared";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useHostCommands } from "@/hooks/useCommandSync";
import { useMoveSchedule } from "@/hooks/useSchedules";
import { isOlderPeer } from "@/lib/commandSync";
import { scheduleKeys } from "@/lib/queryKeys";
import { moveTargets } from "@/lib/schedules";

const OPTION_CLASS =
  "flex w-full flex-col gap-1 rounded-md border p-3 text-left outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60";

interface Props {
  from: string | null;
  schedule: ScheduleView;
  onClose: () => void;
}

/**
 * Move to…: every other node, one that cannot take the schedule disabled with why — a node that
 * lacks the command links to Settings, where Sync puts it there. Mounted per opening.
 */
export function MoveScheduleSheet({ from, schedule: s, onClose }: Props) {
  const { hosts, loading } = useHostCommands();
  const qc = useQueryClient();
  const move = useMoveSchedule();
  // Each node's zone, from the lists the page already holds: a node not read yet just goes unnamed.
  // A node whose list answered the relay's catch-all 404 has no schedules to move into.
  const zones = new Map<string | null, string>();
  const older = new Set<string | null>();
  for (const h of hosts) {
    const state = qc.getQueryState<SchedulesAnswer>(scheduleKeys.list(h.host));
    if (state?.data?.timeZone) zones.set(h.host, state.data.timeZone);
    if (isOlderPeer(state?.error, h.host)) older.add(h.host);
  }
  const targets = moveTargets(s, from, hosts, zones, new Date(), older);
  // The command is what a node lacks once it is online, read, current and maps the project: Sync fixes that.
  const lacksCommand = (host: string | null) => {
    const h = hosts.find((x) => x.host === host);
    return !!h && h.online && h.commands !== null && !older.has(host) && h.projects.includes(s.project);
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className={SHEET_CONTENT_CLASS}>
        <SheetHeader className="pr-12">
          <SheetTitle>Move to…</SheetTitle>
          <SheetDescription>
            {s.command?.name ?? s.commandId} in {s.project} at {s.time}. It keeps its time, in the new node's zone.
          </SheetDescription>
        </SheetHeader>
        {loading ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <ul className="flex flex-col gap-2 px-4 pb-4">
            {targets.map((t) => (
              <li key={t.name} className="flex flex-col gap-1">
                <button
                  type="button"
                  className={OPTION_CLASS}
                  disabled={t.unavailable !== null || move.isPending}
                  onClick={() => move.mutate({ schedule: s, from, to: t.host }, { onSuccess: onClose })}
                >
                  <span className="text-sm font-medium">
                    {t.name}
                    {t.unavailable && <span className="font-normal text-muted-foreground"> · {t.unavailable}</span>}
                  </span>
                  {t.note && <span className="text-xs text-muted-foreground">{t.note}</span>}
                </button>
                {t.unavailable !== null && lacksCommand(t.host) && (
                  <Link to="/settings#commands" className="px-3 text-xs underline underline-offset-2">
                    Sync in Settings
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
