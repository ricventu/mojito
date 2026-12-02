import type { Command, ScheduleView } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import type { HostCommands } from "../../src/lib/commandSync";
import { daysLabel, moveSchedule, moveTargets, outcomeLabel, scheduleError, schedulePath, schedulesPath } from "../../src/lib/schedules";

const now = new Date("2026-12-02T12:00:00Z");

describe("daysLabel", () => {
  it("names the day sets", () => {
    expect(daysLabel([])).toBe("every day");
    expect(daysLabel([1, 2, 3, 4, 5])).toBe("Mon–Fri");
    expect(daysLabel([0, 6])).toBe("Sat, Sun");
    expect(daysLabel([1, 3])).toBe("Mon, Wed");
    expect(daysLabel([1, 2, 3])).toBe("Mon–Wed");
    expect(daysLabel([6, 0, 5])).toBe("Fri–Sun");
  });
});

describe("outcomeLabel", () => {
  it("covers every outcome", () => {
    expect(outcomeLabel(null, "UTC", now)).toEqual({ text: "Not run yet", tone: "muted" });
    expect(outcomeLabel({ at: "2026-12-02T03:00:00Z", outcome: "started" }, "UTC", now)).toEqual({ text: "Started 03:00", tone: "success" });
    expect(outcomeLabel({ at: "2026-12-02T03:00:00Z", outcome: "alreadyOpen" }, "UTC", now).text).toBe("Skipped — already open");
    expect(outcomeLabel({ at: "2026-12-02T03:00:00Z", outcome: "error", error: "boom" }, "UTC", now)).toEqual({ text: "Error: boom", tone: "danger" });
  });
  it("reads the time and the day in the node's zone", () => {
    const run = { at: "2026-12-01T23:30:00Z", outcome: "started" as const };
    expect(outcomeLabel(run, "Europe/Rome", now).text).toBe("Started 00:30");
    expect(outcomeLabel(run, "UTC", now).text).toBe("Started 23:30, 1 Dec");
  });
});

const cmd = (over: Partial<Command> = {}): Command => ({
  id: "clean", name: "Clean", icon: "zap", project: null, excluded: [], model: "sonnet", effort: "high", worktree: false, prompt: "a", ...over,
});
const host = (h: string | null, commands: Command[] | null, over: Partial<HostCommands> = {}): HostCommands => ({
  host: h, name: h ?? "self", online: true, projects: ["Web"], commands, ...over,
});
const sched = (): ScheduleView => ({
  id: "s1", project: "Web", commandId: "clean", time: "03:00", days: [], enabled: true, createdAt: "", lastRun: null,
  command: { name: "Clean", icon: "zap" },
});
const zones = new Map<string | null, string>([[null, "UTC"], ["mac", "UTC"], ["box", "UTC"]]);

describe("moveTargets", () => {
  it("excludes the source and keeps order", () => {
    const hosts = [host(null, [cmd()]), host("mac", [cmd()]), host("box", [cmd()])];
    expect(moveTargets(sched(), null, hosts, zones, now)).toEqual([
      { host: "mac", name: "mac", unavailable: null, note: null },
      { host: "box", name: "box", unavailable: null, note: null },
    ]);
  });
  it("says why a host cannot take it", () => {
    const hosts = [
      host(null, [cmd()]),
      host("mac", [cmd()], { online: false }),
      host("box", null),
      host("pi", [cmd()], { projects: [] }),
      host("nas", []),
    ];
    const t = moveTargets(sched(), null, hosts, zones, now);
    expect(t.map((x) => x.unavailable)).toEqual(["offline", "offline", "no Web here", "no Clean here"]);
  });
  it("says a host whose schedules answered a 404 runs an older Mojito", () => {
    const hosts = [host(null, [cmd()]), host("mac", [cmd()]), host("box", [cmd()], { online: false })];
    const t = moveTargets(sched(), null, hosts, zones, now, new Set(["mac", "box"]));
    expect(t.map((x) => x.unavailable)).toEqual(["runs an older Mojito", "offline"]);
  });
  it("notes a command that differs", () => {
    const hosts = [host(null, [cmd()]), host("mac", [cmd({ prompt: "b", editedAt: "2026-11-28T10:00:00Z" })])];
    expect(moveTargets(sched(), null, hosts, zones, now)[0].note).toBe("Clean differs here (edited 28 Nov)");
  });
  it("notes another zone, after the differs note", () => {
    const z = new Map<string | null, string>([[null, "UTC"], ["mac", "Europe/Rome"]]);
    expect(moveTargets(sched(), null, [host(null, [cmd()]), host("mac", [cmd()])], z, now)[0].note).toBe("03:00 in Europe/Rome");
    const hosts = [host(null, [cmd()]), host("mac", [cmd({ prompt: "b", editedAt: "2026-11-28T10:00:00Z" })])];
    expect(moveTargets(sched(), null, hosts, z, now)[0].note).toBe("Clean differs here (edited 28 Nov) · 03:00 in Europe/Rome");
  });
  it("names the command by its id when it no longer exists", () => {
    const s = { ...sched(), command: null };
    expect(moveTargets(s, null, [host(null, []), host("mac", [])], zones, now)[0].unavailable).toBe("no clean here");
  });
});

describe("scheduleError and paths", () => {
  it("reads a peer's 404 as an older Mojito", () => {
    expect(scheduleError(new ApiError(404, "x", null), "mac")).toBe("runs an older Mojito");
    expect(scheduleError(new ApiError(404, "x", null), null)).toBe("x");
  });
  it("builds paths", () => {
    expect(schedulesPath).toBe("/api/schedules");
    expect(schedulePath("a/b")).toBe("/api/schedules/a%2Fb");
  });
});

describe("moveSchedule", () => {
  const sched: ScheduleView = {
    id: "sch-0123abcd",
    project: "mojito",
    commandId: "clean",
    time: "03:00",
    days: [1, 2],
    enabled: true,
    createdAt: "2026-12-01T00:00:00Z",
    lastRun: null,
    command: null,
  };
  const body = { project: "mojito", commandId: "clean", time: "03:00", days: [1, 2], enabled: true };

  it("creates on the target, then removes on the source", async () => {
    const calls: [string, unknown][] = [];
    const post = async (path: string, b?: unknown) => void calls.push([path, b]);
    expect(await moveSchedule(sched, null, "mac", post)).toBe("moved");
    expect(calls).toEqual([
      ["/api/peers/mac/schedules", body],
      ["/api/schedules/sch-0123abcd/remove", undefined],
    ]);
  });
  it("changes nothing when the create fails", async () => {
    const calls: string[] = [];
    const post = async (path: string) => {
      calls.push(path);
      throw new Error("no");
    };
    await expect(moveSchedule(sched, null, "mac", post)).rejects.toThrow("no");
    expect(calls).toHaveLength(1);
  });
  it("reports a copy when the remove fails", async () => {
    const post = async (path: string) => {
      if (path.endsWith("/remove")) throw new Error("no");
    };
    expect(await moveSchedule(sched, "mac", null, post)).toBe("copied");
  });
});
