import type { Schedule, ScheduleRun } from "@mojito/shared";
import type { Db } from "./db";

interface Row {
  id: string;
  project: string;
  command_id: string;
  time: string;
  days: string;
  enabled: number;
  created_at: string;
  last_run: string | null;
}

// A JSON column that does not parse (a hand-edited or truncated row) reads as its fallback
// instead of throwing out of every list() — one bad row would take the whole schedules list down.
function parseJson<T>(text: string | null, fallback: T): T {
  if (text === null) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/**
 * The weekdays, kept only when they are a list: a column that parses to anything else would throw
 * out of `isDue`, outside `fireDue`'s per-schedule guard, and stop every schedule on every tick.
 */
function readDays(text: string): number[] {
  const days = parseJson<unknown>(text, []);
  if (!Array.isArray(days)) return [];
  return days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6);
}

const toSchedule = (r: Row): Schedule => ({
  id: r.id,
  project: r.project,
  commandId: r.command_id,
  time: r.time,
  days: readDays(r.days),
  enabled: r.enabled === 1,
  createdAt: r.created_at,
  lastRun: parseJson<ScheduleRun | null>(r.last_run, null),
});

export class SchedulesRepo {
  constructor(private db: Db) {}

  list(): Schedule[] {
    return (this.db.prepare("SELECT * FROM schedules ORDER BY time, id").all() as Row[]).map(toSchedule);
  }

  get(id: string): Schedule | null {
    const r = this.db.prepare("SELECT * FROM schedules WHERE id = ?").get(id) as Row | undefined;
    return r ? toSchedule(r) : null;
  }

  count(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM schedules").get() as { n: number }).n;
  }

  /** `firedMinute` seeds `claimMinute`'s key: that minute counts as already fired. */
  insert(s: Schedule, firedMinute: string | null = null): void {
    this.db
      .prepare(
        `INSERT INTO schedules (id, project, command_id, time, days, enabled, created_at, last_run, last_fired)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        s.id,
        s.project,
        s.commandId,
        s.time,
        JSON.stringify(s.days),
        s.enabled ? 1 : 0,
        s.createdAt,
        s.lastRun ? JSON.stringify(s.lastRun) : null,
        firedMinute,
      );
  }

  /** Edits the schedule's definition; its creation time and last run stay. */
  update(id: string, f: Pick<Schedule, "project" | "commandId" | "time" | "days" | "enabled">): Schedule | null {
    this.db
      .prepare("UPDATE schedules SET project = ?, command_id = ?, time = ?, days = ?, enabled = ? WHERE id = ?")
      .run(f.project, f.commandId, f.time, JSON.stringify(f.days), f.enabled ? 1 : 0, id);
    return this.get(id);
  }

  remove(id: string): boolean {
    return this.db.prepare("DELETE FROM schedules WHERE id = ?").run(id).changes === 1;
  }

  /** Atomic: true only for the first caller with this minute key (one UPDATE, no read first). */
  claimMinute(id: string, minuteKey: string): boolean {
    return (
      this.db
        .prepare("UPDATE schedules SET last_fired = ? WHERE id = ? AND (last_fired IS NULL OR last_fired <> ?)")
        .run(minuteKey, id, minuteKey).changes === 1
    );
  }

  setLastRun(id: string, run: ScheduleRun): void {
    this.db.prepare("UPDATE schedules SET last_run = ? WHERE id = ?").run(JSON.stringify(run), id);
  }

  /** Follows a project rename; answers the rows changed. */
  renameProject(from: string, to: string): number {
    return this.db.prepare("UPDATE schedules SET project = ? WHERE project = ?").run(to, from).changes;
  }
}
