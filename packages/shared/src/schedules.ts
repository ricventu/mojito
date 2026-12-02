import type { CommandIcon } from "./commands";

/*
 * Schedules: a node runs one of its commands in a project at a set time, daily or on chosen
 * weekdays. Plain types and functions only; the zod body lives in `scheduleSchemas.ts` so the
 * board's eager chunk carries no zod.
 */

export const SCHEDULES_MAX = 100;

/** How a firing ended: a session started, the command's session was already open, or it failed. */
export type ScheduleOutcome = "started" | "alreadyOpen" | "error";

export interface ScheduleRun {
  /** ISO instant of the firing. */
  at: string;
  outcome: ScheduleOutcome;
  sessionId?: string;
  error?: string;
}

export interface Schedule {
  id: string;
  project: string;
  commandId: string;
  /** `HH:MM`, 24 h, in the node's time zone. */
  time: string;
  /** Weekdays, 0 = Sunday … 6 = Saturday; empty = every day. */
  days: number[];
  enabled: boolean;
  createdAt: string;
  lastRun: ScheduleRun | null;
}

/** A schedule with its command's name and icon; `null` when the command no longer exists. */
export interface ScheduleView extends Schedule {
  command: { name: string; icon: CommandIcon } | null;
}

export interface SchedulesAnswer {
  /** The node's IANA time zone, which `time` is read in. */
  timeZone: string;
  schedules: ScheduleView[];
}

export const isScheduleId = (id: string): boolean => /^sch-[0-9a-f]{8}$/.test(id);

/** Unique and sorted; all seven days is the same as none (every day), so it is stored as `[]`. */
export function canonicalDays(days: number[]): number[] {
  const unique = [...new Set(days)].sort((a, b) => a - b);
  return unique.length === 7 ? [] : unique;
}
