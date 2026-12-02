import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Command, MojitoEvent, Schedule, SessionMeta } from "@mojito/shared";
import { DEFAULT_COMMANDS } from "@mojito/shared";
import { openDb } from "../../src/db/db";
import { SchedulesRepo } from "../../src/db/schedules";
import { SettingsRepo } from "../../src/db/settings";
import { EventBus } from "../../src/events/bus";
import type { LaunchDeps } from "../../src/sessions/launch";
import { fireDue, isDue, localMinute, startScheduler, type SchedulerDeps } from "../../src/schedules/scheduler";

const command: Command = {
  ...DEFAULT_COMMANDS[0]!,
  id: "cmd-a1b2c3",
  name: "Nightly",
  project: null,
  excluded: [],
};
const NOW = new Date(2026, 11, 3, 3, 7, 42); // local; Thursday
const session = { id: "mj-web-cmd-a1b2c3" } as SessionMeta;

const sched = (over: Partial<Schedule> = {}): Schedule => ({
  id: "sch-00000001",
  project: "Web",
  commandId: "cmd-a1b2c3",
  time: "03:07",
  days: [],
  enabled: true,
  createdAt: "2026-12-02T10:00:00.000Z",
  lastRun: null,
  ...over,
});

const setup = (run?: SchedulerDeps["run"]) => {
  const db = openDb(":memory:");
  const settings = new SettingsRepo(db);
  settings.setCommands({ items: [command], removed: [] });
  const schedules = new SchedulesRepo(db);
  const bus = new EventBus();
  const events: MojitoEvent[] = [];
  bus.subscribe((e) => events.push(e));
  const runFn = vi.fn(run ?? (async () => ({ ok: true as const, session, alreadyOpen: false })));
  const deps: SchedulerDeps = {
    schedules,
    settings,
    launch: {} as LaunchDeps,
    bus,
    now: () => NOW,
    run: runFn,
  };
  return { db, deps, schedules, settings, events, runFn };
};

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("localMinute", () => {
  it("reads the local clock", () => {
    expect(localMinute(NOW)).toEqual({ key: "2026-12-03T03:07", hhmm: "03:07", weekday: 4 });
  });
});

describe("isDue", () => {
  const m = { hhmm: "03:07", weekday: 4 };
  it("honours enabled, time and days", () => {
    expect(isDue(sched(), m)).toBe(true);
    expect(isDue(sched({ days: [1, 2, 3, 4, 5] }), m)).toBe(true);
    expect(isDue(sched({ days: [1, 2, 3, 4, 5] }), { ...m, weekday: 0 })).toBe(false);
    expect(isDue(sched({ enabled: false }), m)).toBe(false);
    expect(isDue(sched({ time: "03:08" }), m)).toBe(false);
  });
});

describe("fireDue", () => {
  it("fires a due schedule once and records started", async () => {
    const { deps, schedules, events, runFn } = setup();
    schedules.insert(sched());
    await fireDue(deps);
    await fireDue(deps);
    expect(runFn).toHaveBeenCalledTimes(1);
    expect(runFn.mock.calls[0]![0]).toBe("Web");
    expect(runFn.mock.calls[0]![1].id).toBe("cmd-a1b2c3");
    expect(schedules.get("sch-00000001")!.lastRun).toEqual({
      at: NOW.toISOString(),
      outcome: "started",
      sessionId: "mj-web-cmd-a1b2c3",
    });
    expect(events).toContainEqual({ type: "schedules.changed" });
    expect(log).toHaveBeenCalledWith("schedule sch-00000001 (Nightly in Web): started");
  });

  it("a second scheduler over the same db in the same minute does not fire again", async () => {
    const first = setup();
    first.schedules.insert(sched());
    await fireDue(first.deps);
    const second = setup();
    const again: SchedulerDeps = { ...second.deps, schedules: new SchedulesRepo(first.db), settings: first.settings };
    await fireDue(again);
    expect(second.runFn).not.toHaveBeenCalled();
  });

  it("records alreadyOpen without starting anything", async () => {
    const { deps, schedules } = setup(async () => ({ ok: true, session, alreadyOpen: true }));
    schedules.insert(sched());
    await fireDue(deps);
    expect(schedules.get("sch-00000001")!.lastRun).toEqual({
      at: NOW.toISOString(),
      outcome: "alreadyOpen",
      sessionId: "mj-web-cmd-a1b2c3",
    });
  });

  it("records a refused launch as an error", async () => {
    const { deps, schedules } = setup(async () => ({ ok: false, status: 400, error: "project path is missing" }));
    schedules.insert(sched());
    await fireDue(deps);
    expect(schedules.get("sch-00000001")!.lastRun).toEqual({
      at: NOW.toISOString(),
      outcome: "error",
      error: "project path is missing",
    });
  });

  it("keeps the session id of a refused launch", async () => {
    const { deps, schedules } = setup(async () => ({ ok: false, status: 409, error: "busy", sessionId: "mj-web-x" }));
    schedules.insert(sched());
    await fireDue(deps);
    expect(schedules.get("sch-00000001")!.lastRun).toMatchObject({ outcome: "error", sessionId: "mj-web-x" });
  });

  it("runs the command as it is now, never a copy", async () => {
    const { deps, schedules, settings, runFn } = setup();
    schedules.insert(sched());
    settings.setCommands({ items: [{ ...command, prompt: "new prompt", model: "opus" }], removed: [] });
    await fireDue(deps);
    expect(runFn.mock.calls[0]![1]).toMatchObject({ prompt: "new prompt", model: "opus" });
  });

  it("records a missing command as an error", async () => {
    const { deps, schedules, runFn } = setup();
    schedules.insert(sched({ commandId: "cmd-ffffff" }));
    await fireDue(deps);
    expect(runFn).not.toHaveBeenCalled();
    expect(schedules.get("sch-00000001")!.lastRun).toMatchObject({
      outcome: "error",
      error: "command not found: cmd-ffffff",
    });
  });

  it("an excluded project counts as a missing command", async () => {
    const { deps, schedules, settings, runFn } = setup();
    settings.setCommands({ items: [{ ...command, excluded: ["Web"] }], removed: [] });
    schedules.insert(sched());
    await fireDue(deps);
    expect(runFn).not.toHaveBeenCalled();
    expect(schedules.get("sch-00000001")!.lastRun?.error).toBe("command not found: cmd-a1b2c3");
  });

  it("one failing launch does not stop the next", async () => {
    let n = 0;
    const { deps, schedules } = setup(async () => {
      if (n++ === 0) throw new Error("tmux exploded");
      return { ok: true, session, alreadyOpen: false };
    });
    schedules.insert(sched({ id: "sch-00000001" }));
    schedules.insert(sched({ id: "sch-00000002", project: "Api" }));
    await fireDue(deps);
    const runs = schedules.list().map((s) => s.lastRun?.outcome).sort();
    expect(runs).toEqual(["error", "started"]);
    expect(schedules.list().find((s) => s.lastRun?.outcome === "error")!.lastRun!.error).toBe("tmux exploded");
  });

  it("does not fire a disabled schedule or another minute", async () => {
    const { deps, schedules, runFn } = setup();
    schedules.insert(sched({ enabled: false }));
    schedules.insert(sched({ id: "sch-00000002", time: "03:08" }));
    await fireDue(deps);
    expect(runFn).not.toHaveBeenCalled();
  });
});

describe("startScheduler", () => {
  it("ticks fireDue every 15 s and stops through the canceller", async () => {
    const { deps, schedules, runFn } = setup();
    schedules.insert(sched());
    const stop = vi.fn();
    const every = vi.fn((_fn: () => void, _ms: number) => stop);
    const cancel = startScheduler({ ...deps, every });
    expect(every).toHaveBeenCalledWith(expect.any(Function), 15_000);
    every.mock.calls[0]![0]();
    await vi.waitFor(() => expect(runFn).toHaveBeenCalledTimes(1));
    cancel();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
