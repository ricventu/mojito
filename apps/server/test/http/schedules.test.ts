import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScheduleView, SessionMeta } from "@mojito/shared";
import { fireDue } from "../../src/schedules/scheduler";
import { setup } from "./setup";

const web = { name: "Web", path: "/repo/web", teamKey: "RIC" };
const body = { project: "Web", commandId: "clean", time: "03:00", days: [1, 2], enabled: true };

function ready() {
  const s = setup();
  s.projects.upsert(web);
  return s;
}
const post = (s: ReturnType<typeof ready>, path: string, json?: unknown) => s.req(path, { method: "POST", json });

afterEach(() => vi.restoreAllMocks());

describe("schedule routes", () => {
  it("names no command once the project is no longer mapped here", async () => {
    const s = ready();
    expect((await post(s, "/api/schedules", body)).status).toBe(201);
    s.projects.remove("Web");
    const answer = (await (await s.req("/api/schedules")).json()) as { schedules: ScheduleView[] };
    expect(answer.schedules[0]?.command).toBeNull();
  });

  it("creates a schedule and names its command", async () => {
    const s = ready();
    const res = await post(s, "/api/schedules", body);
    expect(res.status).toBe(201);
    const { schedule } = (await res.json()) as { schedule: ScheduleView };
    expect(schedule.id).toMatch(/^sch-[0-9a-f]{8}$/);
    expect(schedule.command).toEqual({ name: "Clean", icon: "brush-cleaning" });
    expect(schedule.lastRun).toBeNull();
    expect(s.events).toContainEqual({ type: "schedules.changed" });
  });

  it("a schedule created in its own minute waits for the next day", async () => {
    const created = new Date(2026, 11, 3, 3, 0, 30); // local, like the scheduler's clock
    const s = setup({ now: () => created.getTime() });
    s.projects.upsert(web);
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect((await post(s, "/api/schedules", { ...body, days: [] })).status).toBe(201);
    const run = vi.fn(async () => ({ ok: true as const, session: { id: "mj-web-clean" } as SessionMeta, alreadyOpen: false }));
    const tick = (at: Date) =>
      fireDue({ schedules: s.deps.schedules, settings: s.settings, launch: s.launch, bus: s.bus, now: () => at, run });
    await tick(new Date(2026, 11, 3, 3, 0, 45));
    expect(run).not.toHaveBeenCalled();
    await tick(new Date(2026, 11, 4, 3, 0, 10));
    expect(run).toHaveBeenCalledOnce();
  });

  it("404s an unmapped project and a command not offered there", async () => {
    const s = ready();
    const noProject = await post(s, "/api/schedules", { ...body, project: "Nope" });
    expect(noProject.status).toBe(404);
    expect(await noProject.json()).toEqual({ error: "project not found: Nope" });
    const noCommand = await post(s, "/api/schedules", { ...body, commandId: "cmd-aaaaaa" });
    expect(noCommand.status).toBe(404);
    expect(await noCommand.json()).toEqual({ error: "command not found: cmd-aaaaaa" });

    s.settings.setCommands({ items: [], removed: ["clean"] });
    expect((await post(s, "/api/schedules", body)).status).toBe(404);
  });

  it("lists by time, with the zone", async () => {
    const s = ready();
    await post(s, "/api/schedules", { ...body, time: "22:00" });
    await post(s, "/api/schedules", { ...body, time: "03:00" });
    const res = await s.req("/api/schedules");
    const answer = (await res.json()) as { timeZone: string; schedules: ScheduleView[] };
    expect(answer.timeZone.length).toBeGreaterThan(0);
    expect(answer.schedules.map((x) => x.time)).toEqual(["03:00", "22:00"]);
  });

  it("an update keeps lastRun", async () => {
    const s = ready();
    const created = (await (await post(s, "/api/schedules", body)).json()) as { schedule: ScheduleView };
    const id = created.schedule.id;
    s.deps.schedules.setLastRun(id, { at: "2026-12-02T03:00:00.000Z", outcome: "started", sessionId: "mj-web-clean" });
    const res = await post(s, `/api/schedules/${id}`, { ...body, time: "04:30", enabled: false });
    expect(res.status).toBe(200);
    const { schedule } = (await res.json()) as { schedule: ScheduleView };
    expect(schedule).toMatchObject({ id, time: "04:30", enabled: false, lastRun: { outcome: "started" } });
    expect((await post(s, "/api/schedules/sch-00000000", body)).status).toBe(404);
    expect((await post(s, "/api/schedules/sch-XYZ", body)).status).toBe(400);
    expect((await post(s, `/api/schedules/${id}`, { ...body, project: "Nope" })).status).toBe(404);
  });

  it("removes, twice", async () => {
    const s = ready();
    const created = (await (await post(s, "/api/schedules", body)).json()) as { schedule: ScheduleView };
    for (let i = 0; i < 2; i++) {
      const res = await post(s, `/api/schedules/${created.schedule.id}/remove`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    }
    expect(s.deps.schedules.count()).toBe(0);
    expect((await post(s, "/api/schedules/sch-XYZ/remove")).status).toBe(400);
  });

  it("refuses the 101st", async () => {
    const s = ready();
    for (let i = 0; i < 100; i++) {
      s.deps.schedules.insert({ id: `sch-${i.toString(16).padStart(8, "0")}`, project: "Web", commandId: "clean", time: "03:00", days: [], enabled: true, createdAt: "x", lastRun: null });
    }
    const res = await post(s, "/api/schedules", body);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "at most 100 schedules" });
  });
});
