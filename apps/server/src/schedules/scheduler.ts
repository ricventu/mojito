import { commandsFor, effectiveCommands } from "@mojito/shared";
import type { Command, Schedule, ScheduleRun } from "@mojito/shared";
import type { SchedulesRepo } from "../db/schedules";
import type { SettingsRepo } from "../db/settings";
import type { EventBus } from "../events/bus";
import { launchCommand, type LaunchDeps, type ProjectSessionResult } from "../sessions/launch";

/**
 * How often the clock is read. Well under a minute, so a tick always lands inside every minute
 * even when the loop is delayed; `claimMinute` is what keeps a minute from firing twice.
 */
const TICK_MS = 15_000;

export interface SchedulerDeps {
  schedules: SchedulesRepo;
  settings: Pick<SettingsRepo, "get">;
  launch: LaunchDeps;
  bus: EventBus;
  now(): Date;
  every?(fn: () => void, ms: number): () => void;
  run?(project: string, command: Command, launch: LaunchDeps): Promise<ProjectSessionResult>;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/**
 * The minute a Date falls in on this node's own clock — schedules are written in the node's time
 * zone — as a key to claim (`YYYY-MM-DDTHH:MM`), the `HH:MM` to compare and the weekday (0 = Sunday).
 */
export function localMinute(d: Date): { key: string; hhmm: string; weekday: number } {
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return { key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hhmm}`, hhmm, weekday: d.getDay() };
}

/** Enabled, at this time, on this weekday (no days = every day). */
export const isDue = (s: Schedule, m: { hhmm: string; weekday: number }): boolean =>
  s.enabled && s.time === m.hhmm && (s.days.length === 0 || s.days.includes(m.weekday));

async function fire(s: Schedule, deps: SchedulerDeps): Promise<{ run: ScheduleRun; label: string }> {
  const at = deps.now().toISOString();
  const command = commandsFor(effectiveCommands(deps.settings.get().commands), s.project).find(
    (c) => c.id === s.commandId,
  );
  if (!command) return { label: s.commandId, run: { at, outcome: "error", error: `command not found: ${s.commandId}` } };
  try {
    const result = await (deps.run ?? launchCommand)(s.project, command, deps.launch);
    if (!result.ok) return { label: command.name, run: { at, outcome: "error", error: result.error } };
    return {
      label: command.name,
      run: { at, outcome: result.alreadyOpen ? "alreadyOpen" : "started", sessionId: result.session.id },
    };
  } catch (err) {
    return { label: command.name, run: { at, outcome: "error", error: err instanceof Error ? err.message : String(err) } };
  }
}

/**
 * Fires every schedule due in the current minute. The minute is claimed in the database before
 * anything runs, so a second tick, or a second process over the same file (a restart), cannot
 * fire it again. One at a time: two launches of one project at once gain nothing, and one failing
 * never stops the next.
 */
export async function fireDue(deps: SchedulerDeps): Promise<void> {
  const m = localMinute(deps.now());
  for (const s of deps.schedules.list()) {
    if (!isDue(s, m) || !deps.schedules.claimMinute(s.id, m.key)) continue;
    try {
      const { run, label } = await fire(s, deps);
      deps.schedules.setLastRun(s.id, run);
      deps.bus.emit({ type: "schedules.changed" });
      console.log(`schedule ${s.id} (${label} in ${s.project}): ${run.outcome}${run.error ? ` — ${run.error}` : ""}`);
    } catch (err) {
      console.error(`schedule ${s.id} failed:`, err);
    }
  }
}

/** Ticks `fireDue` every 15 s; returns the stop function. */
export function startScheduler(deps: SchedulerDeps): () => void {
  const every =
    deps.every ??
    ((fn, ms) => {
      const t = setInterval(fn, ms);
      return () => clearInterval(t);
    });
  // A tick still running when the next arrives would walk the same minute twice; the claim makes
  // that harmless, but skipping it keeps launches strictly one after another.
  let busy = false;
  return every(() => {
    if (busy) return;
    busy = true;
    void fireDue(deps)
      .catch((err) => console.error("scheduler tick failed:", err))
      .finally(() => {
        busy = false;
      });
  }, TICK_MS);
}
