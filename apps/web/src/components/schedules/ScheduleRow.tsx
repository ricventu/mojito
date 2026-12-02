import { useEffect, useState } from "react";
import { ArrowRightLeft, EllipsisVertical, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router";
import type { ScheduleView } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { useRemoveSchedule, useToggleSchedule } from "@/hooks/useSchedules";
import { CommandIconView } from "@/lib/commandIcons";
import { confirmTap } from "@/lib/confirmTap";
import { sessionHref } from "@/lib/host";
import { daysLabel, outcomeLabel } from "@/lib/schedules";
import { cn } from "@/lib/utils";

/** How long Delete waits for the confirming second tap. */
const CONFIRM_MS = 3000;

const TONE_CLASS = { muted: "text-muted-foreground", success: "text-success", danger: "text-danger" } as const;

interface Props {
  host: string | null;
  schedule: ScheduleView;
  /** The node's zone, which the last run's time is shown in. */
  timeZone: string;
  /** Whether the last run's session is still listed, so its link leads somewhere. */
  sessionListed: boolean;
  onEdit: () => void;
  /** Null without peers. */
  onMove: (() => void) | null;
}

/** One schedule: its command, project and time, an on/off switch, how it last ran, and a menu. */
export function ScheduleRow({ host, schedule: s, timeZone, sessionListed, onEdit, onMove }: Props) {
  const toggle = useToggleSchedule(host);
  const remove = useRemoveSchedule(host);
  /** When Delete was armed; null = not armed. */
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const confirming = armedAt !== null;
  const outcome = outcomeLabel(s.lastRun, timeZone);
  const name = s.command?.name ?? "Command not found";
  // The toggle's hook stays pending until the list is re-read, so the switch never flips back mid-way.
  const enabled = toggle.isPending ? !toggle.variables.enabled : s.enabled;

  useEffect(() => {
    if (armedAt === null) return;
    const timer = setTimeout(() => setArmedAt(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [armedAt]);

  return (
    <li className="flex items-center gap-2 py-2.5 pr-1 pl-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("flex min-w-0 items-center gap-2 text-sm font-medium", !s.command && "text-danger", !enabled && "opacity-60")}>
          {s.command && <CommandIconView icon={s.command.icon} />}
          <span className="truncate">{name}</span>
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {s.project} · <span className="tabular-nums">{s.time}</span> · {daysLabel(s.days)}
        </span>
        <span className={cn("truncate text-xs", TONE_CLASS[outcome.tone])}>
          {outcome.text}
          {sessionListed && s.lastRun?.sessionId && (
            <>
              {" · "}
              <Link to={sessionHref(host, s.lastRun.sessionId)} className="underline underline-offset-2">
                Open
              </Link>
            </>
          )}
        </span>
      </div>
      {/* A broken row cannot be switched: the node refuses any edit naming a command it does not offer. */}
      <Switch
        checked={enabled}
        disabled={toggle.isPending || !s.command}
        title={s.command ? undefined : "Command not found: edit or delete it"}
        aria-label={
          s.command
            ? `${s.command.name} at ${s.time} ${enabled ? "on" : "off"}`
            : `Command not found at ${s.time}: edit or delete it`
        }
        onCheckedChange={() => toggle.mutate(s)}
      />
      <DropdownMenu onOpenChange={(open) => !open && setArmedAt(null)}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label={`Actions for ${name} at ${s.time}`}>
            <EllipsisVertical size={16} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil size={16} /> Edit
          </DropdownMenuItem>
          {onMove && (
            <DropdownMenuItem onSelect={onMove}>
              <ArrowRightLeft size={16} /> Move to…
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            variant="destructive"
            disabled={remove.isPending}
            onSelect={(e) => {
              // The first tap only arms it and keeps the menu open for the second; a double-click's
              // second half is ignored, since a deleted schedule cannot be brought back.
              const now = Date.now();
              const what = confirmTap(armedAt, now);
              if (what === "confirm") return remove.mutate(s.id);
              e.preventDefault();
              if (what === "arm") setArmedAt(now);
            }}
          >
            <Trash2 size={16} /> {confirming ? "Tap again to delete" : "Delete"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
