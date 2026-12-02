import { randomBytes } from "node:crypto";
import {
  commandsFor,
  effectiveCommands,
  isScheduleId,
  ScheduleBody,
  SCHEDULES_MAX,
  type Schedule,
  type ScheduleView,
  type SchedulesAnswer,
} from "@mojito/shared";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { localMinute } from "../../schedules/scheduler";
import { parseBody } from "../body";

/**
 * The schedules (spec `2026-12-02-command-schedules-design.md`): quick commands run at a time of
 * day on this instance. GET and POST only — the peer relay carries no PUT or DELETE, so an edit
 * and a remove are POSTs too. Relayed to peers (`peers/relay.ts`).
 */
export function scheduleRoutes(deps: AppDeps): Hono {
  const commandsOf = (project: string) => commandsFor(effectiveCommands(deps.settings.get().commands), project);

  // A project no longer mapped here names no command either: `commandsFor` offers an "All projects"
  // command on any name, so the lookup alone would show healthy a schedule that can only fail.
  const view = (s: Schedule): ScheduleView => {
    const found = deps.projects.get(s.project) ? commandsOf(s.project).find((c) => c.id === s.commandId) : undefined;
    return { ...s, command: found ? { name: found.name, icon: found.icon } : null };
  };

  /** The project and the command must exist here and be offered on it; the error is ready for a 404. */
  const missing = (b: ScheduleBody): string | null => {
    if (!deps.projects.get(b.project)) return `project not found: ${b.project}`;
    if (!commandsOf(b.project).some((c) => c.id === b.commandId)) return `command not found: ${b.commandId}`;
    return null;
  };

  const changed = () => deps.bus.emit({ type: "schedules.changed" });

  return new Hono()
    .get("/schedules", (c) => {
      const schedules = deps.schedules
        .list()
        .map(view)
        .sort((a, b) => a.time.localeCompare(b.time) || (a.command?.name ?? "").localeCompare(b.command?.name ?? "", "en"));
      const answer: SchedulesAnswer = { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, schedules };
      return c.json(answer);
    })
    .post("/schedules", async (c) => {
      const body = await parseBody(c, ScheduleBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const absent = missing(body.data);
      if (absent) return c.json({ error: absent }, 404);
      if (deps.schedules.count() >= SCHEDULES_MAX) return c.json({ error: `at most ${SCHEDULES_MAX} schedules` }, 409);
      const now = new Date((deps.now ?? Date.now)());
      const schedule: Schedule = {
        ...body.data,
        id: `sch-${randomBytes(4).toString("hex")}`,
        createdAt: now.toISOString(),
        lastRun: null,
      };
      // Its own minute counts as fired: one created, or moved here, at 03:00:30 for 03:00 must not
      // run at once (a move would run it twice, once on each node). It waits for the next day.
      deps.schedules.insert(schedule, localMinute(now).key);
      changed();
      return c.json({ schedule: view(schedule) }, 201);
    })
    .post("/schedules/:id", async (c) => {
      const id = c.req.param("id");
      if (!isScheduleId(id)) return c.json({ error: "invalid schedule id" }, 400);
      const body = await parseBody(c, ScheduleBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      if (!deps.schedules.get(id)) return c.json({ error: `schedule not found: ${id}` }, 404);
      const absent = missing(body.data);
      if (absent) return c.json({ error: absent }, 404);
      const schedule = deps.schedules.update(id, body.data);
      if (!schedule) return c.json({ error: `schedule not found: ${id}` }, 404);
      changed();
      return c.json({ schedule: view(schedule) });
    })
    .post("/schedules/:id/remove", (c) => {
      const id = c.req.param("id");
      if (!isScheduleId(id)) return c.json({ error: "invalid schedule id" }, 400);
      // An unknown id is as removed as it gets: a move's retry must not fail on a delete that already happened.
      if (deps.schedules.remove(id)) changed();
      return c.json({ ok: true });
    });
}
