import { describe, expect, it } from "vitest";
import type { ScheduleView } from "@mojito/shared";
import { setup } from "./setup";

const web = { name: "Web", path: "/repo/web", teamKey: "RIC" };
const body = { project: "Web", commandId: "clean", time: "03:00", days: [1, 2], enabled: true };

function ready() {
  const s = setup();
  s.projects.upsert(web);
  return s;
}
const post = (s: ReturnType<typeof ready>, path: string, json?: unknown) => s.req(path, { method: "POST", json });

describe("schedule routes", () => {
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
