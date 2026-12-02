import { describe, expect, it } from "vitest";
import type { Schedule } from "@mojito/shared";
import { openDb } from "../../src/db/db";
import { SchedulesRepo } from "../../src/db/schedules";

const sample = (over: Partial<Schedule> = {}): Schedule => ({
  id: "sch-aaaaaa",
  project: "Web",
  commandId: "clean",
  time: "03:00",
  days: [1, 3, 5],
  enabled: true,
  createdAt: "2026-12-02T10:00:00.000Z",
  lastRun: { at: "2026-12-02T03:00:00.000Z", outcome: "started", sessionId: "mj-web-clean" },
  ...over,
});

const setup = () => {
  const db = openDb(":memory:");
  return { db, repo: new SchedulesRepo(db) };
};

describe("SchedulesRepo", () => {
  it("round-trips a schedule", () => {
    const { repo } = setup();
    repo.insert(sample());
    expect(repo.get("sch-aaaaaa")).toEqual(sample());
    expect(repo.get("nope")).toBeNull();
    expect(repo.count()).toBe(1);
  });

  it("lists by time, then id", () => {
    const { repo } = setup();
    repo.insert(sample({ id: "sch-b", time: "09:00" }));
    repo.insert(sample({ id: "sch-c", time: "03:00" }));
    repo.insert(sample({ id: "sch-a", time: "03:00" }));
    expect(repo.list().map((s) => s.id)).toEqual(["sch-a", "sch-c", "sch-b"]);
  });

  it("update keeps createdAt and lastRun, and answers null for an unknown id", () => {
    const { repo } = setup();
    repo.insert(sample());
    const next = repo.update("sch-aaaaaa", { project: "Site", commandId: "x", time: "04:30", days: [], enabled: false });
    expect(next).toEqual(sample({ project: "Site", commandId: "x", time: "04:30", days: [], enabled: false }));
    expect(repo.update("nope", { project: "a", commandId: "b", time: "01:00", days: [], enabled: true })).toBeNull();
  });

  it("remove is true once, then false", () => {
    const { repo } = setup();
    repo.insert(sample());
    expect(repo.remove("sch-aaaaaa")).toBe(true);
    expect(repo.remove("sch-aaaaaa")).toBe(false);
  });

  it("claimMinute is true only for the first caller of a minute", () => {
    const { repo } = setup();
    repo.insert(sample());
    expect(repo.claimMinute("sch-aaaaaa", "2026-12-03T03:00")).toBe(true);
    expect(repo.claimMinute("sch-aaaaaa", "2026-12-03T03:00")).toBe(false);
    expect(repo.claimMinute("sch-aaaaaa", "2026-12-04T03:00")).toBe(true);
  });

  it("setLastRun stores the run", () => {
    const { repo } = setup();
    repo.insert(sample({ lastRun: null }));
    repo.setLastRun("sch-aaaaaa", { at: "2026-12-03T03:00:00.000Z", outcome: "error", error: "boom" });
    expect(repo.get("sch-aaaaaa")?.lastRun).toEqual({ at: "2026-12-03T03:00:00.000Z", outcome: "error", error: "boom" });
  });

  it("renameProject answers the rows changed", () => {
    const { repo } = setup();
    repo.insert(sample());
    expect(repo.renameProject("Web", "Site")).toBe(1);
    expect(repo.get("sch-aaaaaa")?.project).toBe("Site");
    expect(repo.renameProject("Web", "Other")).toBe(0);
  });

  it("reads a bad JSON column with its fallback", () => {
    const { db, repo } = setup();
    repo.insert(sample());
    db.prepare("UPDATE schedules SET days = 'x', last_run = 'y'").run();
    expect(repo.list()[0]).toMatchObject({ days: [], lastRun: null });
  });

  it("reads days that parse but are no list of weekdays as every day's []", () => {
    const { db, repo } = setup();
    repo.insert(sample());
    for (const days of ['{"a":1}', "5", "null", '"mon"']) {
      db.prepare("UPDATE schedules SET days = ?").run(days);
      expect(repo.list()[0]?.days, days).toEqual([]);
    }
    db.prepare("UPDATE schedules SET days = ?").run('[1, 7, -1, 2.5, "3", 6, 0]');
    expect(repo.list()[0]?.days).toEqual([1, 6, 0]);
  });
});
