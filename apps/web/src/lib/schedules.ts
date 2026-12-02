import type { ScheduleRun, ScheduleView } from "@mojito/shared";
import { commandsFor, syncedFieldsEqual } from "@mojito/shared";
import { editedLabel, OLDER_MOJITO, syncError, type HostCommands } from "@/lib/commandSync";
import { hostApi } from "@/lib/host";

export const schedulesPath = "/api/schedules";
export const schedulePath = (id: string) => `/api/schedules/${encodeURIComponent(id)}`;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "every day", a range for a run of 3+ consecutive days (Mon…Sun order), else the names. */
export function daysLabel(days: number[]): string {
  if (days.length === 0) return "every day";
  const order = [...new Set(days)].map((d) => (d + 6) % 7).sort((a, b) => a - b); // Mon = 0 … Sun = 6
  const name = (i: number) => DAY_NAMES[(i + 1) % 7];
  const parts: string[] = [];
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1] === order[j] + 1) j++;
    if (j - i >= 2) parts.push(`${name(order[i])}–${name(order[j])}`);
    else for (let k = i; k <= j; k++) parts.push(name(order[k]));
    i = j + 1;
  }
  return parts.join(", ");
}

/** The run's time in the node's zone; the day too when it is not today there. */
function whenLabel(at: string, timeZone: string, now: Date): string {
  const d = new Date(at);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(d);
  const day = (x: Date) => new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short" }).format(x);
  return day(d) === day(now) ? time : `${time}, ${day(d)}`;
}

/** `now` is a parameter so tests do not depend on the clock. */
export function outcomeLabel(
  run: ScheduleRun | null,
  timeZone: string,
  now: Date = new Date(),
): { text: string; tone: "muted" | "success" | "danger" } {
  if (!run) return { text: "Not run yet", tone: "muted" };
  if (run.outcome === "started") return { text: `Started ${whenLabel(run.at, timeZone, now)}`, tone: "success" };
  if (run.outcome === "alreadyOpen") return { text: "Skipped — already open", tone: "muted" };
  return { text: `Error: ${run.error ?? "unknown error"}`, tone: "danger" };
}

export interface MoveTarget {
  host: string | null;
  name: string;
  /** Why it cannot take the schedule, or null. */
  unavailable: string | null;
  note: string | null;
}

/**
 * Every host but the source, each with why it cannot take the schedule and what to know if it can.
 * `older` = the hosts whose schedules list answered the relay's catch-all 404: no schedules there.
 */
export function moveTargets(
  s: ScheduleView,
  from: string | null,
  hosts: HostCommands[],
  zones: Map<string | null, string>,
  now: Date,
  older: ReadonlySet<string | null> = new Set(),
): MoveTarget[] {
  const source = hosts.find((h) => h.host === from)?.commands?.find((c) => c.id === s.commandId) ?? null;
  const fromZone = zones.get(from);
  return hosts
    .filter((h) => h.host !== from)
    .map((h) => {
      const base = { host: h.host, name: h.name };
      if (!h.online || h.commands === null) return { ...base, unavailable: "offline", note: null };
      if (older.has(h.host)) return { ...base, unavailable: OLDER_MOJITO, note: null };
      if (!h.projects.includes(s.project)) return { ...base, unavailable: `no ${s.project} here`, note: null };
      const mine = commandsFor(h.commands, s.project).find((c) => c.id === s.commandId);
      if (!mine) return { ...base, unavailable: `no ${s.command?.name ?? s.commandId} here`, note: null };
      const notes: string[] = [];
      if (source && !syncedFieldsEqual(source, mine)) notes.push(`${mine.name} differs here (edited ${editedLabel(mine, now)})`);
      const zone = zones.get(h.host);
      if (zone && fromZone && zone !== fromZone) notes.push(`${s.time} in ${zone}`);
      return { ...base, unavailable: null, note: notes.length ? notes.join(" · ") : null };
    });
}

/** Same reading as the sync's: a peer's catch-all 404 is an older Mojito. */
export const scheduleError = syncError;

/**
 * Creates the schedule on `to` first (a failure there throws: nothing changed), then removes it
 * on `from`. A remove that fails leaves it on both, which is "copied" — never a lost schedule.
 */
export async function moveSchedule(
  s: ScheduleView,
  from: string | null,
  to: string | null,
  post: (path: string, body?: unknown) => Promise<unknown>,
): Promise<"moved" | "copied"> {
  const { project, commandId, time, days, enabled } = s;
  await post(hostApi(to, schedulesPath), { project, commandId, time, days, enabled });
  try {
    await post(hostApi(from, `${schedulePath(s.id)}/remove`));
    return "moved";
  } catch {
    return "copied";
  }
}
