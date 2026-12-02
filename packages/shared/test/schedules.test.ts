import { describe, expect, it } from "vitest";
import { canonicalDays, isScheduleId, ScheduleBody } from "../src/index";

describe("schedules", () => {
  it("canonicalDays", () => {
    expect(canonicalDays([5, 1, 1, 3])).toEqual([1, 3, 5]);
    expect(canonicalDays([0, 1, 2, 3, 4, 5, 6])).toEqual([]);
  });
  it("isScheduleId", () => {
    expect(isScheduleId("sch-0a1b2c3d")).toBe(true);
    expect(isScheduleId("sch-0A1B2C3D")).toBe(false);
    expect(isScheduleId("cmd-a1b2c3")).toBe(false);
  });
  it("ScheduleBody", () => {
    const ok = { project: "Web", commandId: "cmd-a1b2c3", time: "03:00", days: [6, 1], enabled: true };
    expect(ScheduleBody.parse(ok).days).toEqual([1, 6]);
    expect(ScheduleBody.safeParse({ ...ok, time: "24:00" }).success).toBe(false);
    expect(ScheduleBody.safeParse({ ...ok, time: "3:00" }).success).toBe(false);
    expect(ScheduleBody.safeParse({ ...ok, days: [7] }).success).toBe(false);
    expect(ScheduleBody.safeParse({ ...ok, commandId: "rm -rf" }).success).toBe(false);
  });
});
