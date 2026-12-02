import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { canonicalDays, commandsFor, type SchedulesAnswer, type ScheduleView } from "@mojito/shared";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useHostCommands } from "@/hooks/useCommandSync";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useSaveSchedule } from "@/hooks/useSchedules";
import { byProjectName } from "@/lib/board";
import { CommandIconView } from "@/lib/commandIcons";
import { freeLaunchHosts } from "@/lib/peers";
import { daysLabel } from "@/lib/schedules";
import { scheduleKeys } from "@/lib/queryKeys";

/** The day toggles in a week's order, Monday first (0 = Sunday, as stored). */
const WEEK = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 0, label: "Sun" },
];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

interface Props {
  /** The schedule being edited and its node; null = a new one. */
  edit: { host: string | null; schedule: ScheduleView } | null;
  onClose: () => void;
}

/**
 * New schedule / Edit: on which node (fixed in Edit — moving is its own action), the project and
 * command there, the time in that node's zone, the days, on or off. The command runs with its own
 * model, effort and worktree, shown read-only. Mounted per opening.
 */
export function ScheduleSheet({ edit, onClose }: Props) {
  const peers = usePeers();
  const projects = useProjects();
  const { hosts: nodes, loading } = useHostCommands();
  const qc = useQueryClient();
  const s = edit?.schedule;
  /** The picked node's name; null = this node. */
  const [hostName, setHostName] = useState<string | null>(null);
  const [project, setProject] = useState(s?.project ?? "");
  const [commandId, setCommandId] = useState(s?.commandId ?? "");
  const [time, setTime] = useState(s?.time ?? "09:00");
  const [days, setDays] = useState<number[]>(s?.days ?? []);
  const [enabled, setEnabled] = useState(s?.enabled ?? true);

  // The project follows the node (its list is the node's), so the node is offered for any project:
  // only an offline peer is disabled.
  const self = peers.data?.self ?? "";
  const selfProjects = (projects.data ?? []).map((p) => p.name);
  const hosts = freeLaunchHosts(null, self, selfProjects, peers.data?.peers ?? []);
  // The pick is kept even when its node goes offline: falling back to another node would save there.
  const picked = hostName === null ? hosts[0] : hosts.find((h) => h.name === hostName);
  const host = edit ? edit.host : (picked?.peer?.name ?? null);
  const nodeProblem = edit ? null : !picked ? "Pick a node" : picked.unavailable && `${picked.name} is ${picked.unavailable}`;
  const node = nodes.find((n) => n.host === host);
  const nodeProjects = [...(node?.projects ?? [])].sort(byProjectName);
  const commands = node?.commands && nodeProjects.includes(project) ? commandsFor(node.commands, project) : [];
  const command = commands.find((c) => c.id === commandId);
  const zone = qc.getQueryData<SchedulesAnswer>(scheduleKeys.list(host))?.timeZone;
  const save = useSaveSchedule(host);
  const valid = !nodeProblem && nodeProjects.includes(project) && command !== undefined && TIME.test(time);

  const pickHost = (name: string) => {
    setHostName(name);
    setProject("");
    setCommandId("");
  };
  const pickProject = (name: string) => {
    setProject(name);
    if (!node?.commands || !commandsFor(node.commands, name).some((c) => c.id === commandId)) setCommandId("");
  };
  // Kept as tapped (all seven stay lit); canonical on save, where all seven is stored as none.
  const toggleDay = (day: number) => setDays((d) => (d.includes(day) ? d.filter((x) => x !== day) : [...d, day]));
  const on = (day: number) => days.includes(day);
  const canonical = canonicalDays(days);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className={SHEET_CONTENT_CLASS}>
        <SheetHeader className="pr-12">
          <SheetTitle>{edit ? "Edit schedule" : "New schedule"}</SheetTitle>
          <SheetDescription>Runs a command in a project at a set time, in the node's own time zone.</SheetDescription>
        </SheetHeader>
        <form
          className="flex flex-col gap-4 px-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            save.mutate({ id: s?.id, body: { project, commandId, time, days: canonical, enabled } }, { onSuccess: onClose });
          }}
        >
          {hosts.length > 1 &&
            (edit ? (
              <p className="text-sm">
                <span className="text-muted-foreground">On </span>
                {node?.name ?? edit.host}
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="schedule-node">Node</Label>
                <Select value={picked?.name ?? ""} onValueChange={pickHost}>
                  <SelectTrigger id="schedule-node" className="w-full">
                    <SelectValue placeholder="No node online" />
                  </SelectTrigger>
                  <SelectContent>
                    {hosts.map((h) => (
                      <SelectItem key={h.name} value={h.name} disabled={h.unavailable !== null}>
                        {h.peer ? h.name : `${h.name} (this one)`}
                        {h.unavailable && <span className="text-muted-foreground"> · {h.unavailable}</span>}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-project">Project</Label>
            <Select value={nodeProjects.includes(project) ? project : ""} onValueChange={pickProject}>
              <SelectTrigger id="schedule-project" className="w-full">
                <SelectValue placeholder={loading ? "Loading…" : nodeProjects.length ? "Pick a project" : "No projects on this node"} />
              </SelectTrigger>
              <SelectContent>
                {nodeProjects.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-command">Command</Label>
            <Select value={command ? command.id : ""} onValueChange={setCommandId} disabled={commands.length === 0}>
              <SelectTrigger id="schedule-command" className="w-full">
                <SelectValue placeholder={loading ? "Loading…" : project ? "No commands for this project" : "Pick a project first"} />
              </SelectTrigger>
              <SelectContent>
                {commands.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <CommandIconView icon={c.icon} />
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {command && (
              <p className="text-xs text-muted-foreground">
                Runs with {command.model} · {command.effort}
                {command.worktree && " · worktree"}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-time">Time{zone && <span className="font-normal text-muted-foreground"> · {zone}</span>}</Label>
            <Input id="schedule-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm leading-none font-medium">Days</legend>
            <div className="grid grid-cols-7 gap-1">
              {WEEK.map(({ day, label }) => (
                <Button
                  key={day}
                  type="button"
                  size="sm"
                  variant={on(day) ? "default" : "outline"}
                  className="px-0"
                  aria-pressed={on(day)}
                  onClick={() => toggleDay(day)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{canonical.length === 0 ? "Every day" : daysLabel(canonical)}</p>
          </fieldset>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="schedule-enabled">Enabled</Label>
            <Switch id="schedule-enabled" checked={enabled} onCheckedChange={setEnabled} />
          </div>
          {nodeProblem && <p className="text-sm text-danger">{nodeProblem}</p>}
          <Button type="submit" disabled={!valid || save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
