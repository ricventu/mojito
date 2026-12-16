import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionMeta } from "@mojito/shared";
import { openDb } from "../../src/db/db";
import { SessionsRepo } from "../../src/db/sessions";
import { SettingsRepo } from "../../src/db/settings";
import type { LaunchResult } from "../../src/sessions/launch";
import {
  START_WAIT_MS,
  closeRun,
  openRun,
  resumeAfterReboot,
  sessionsToResume,
  type RebootResumeDeps,
} from "../../src/sessions/rebootResume";

const STOPPED = 1_000_000;

const row = (id: string, over: Partial<SessionMeta> = {}): SessionMeta => ({
  id,
  kind: "ticket",
  project: "Web",
  ticket: id.slice(3),
  cwd: "/repo/web",
  model: "opus",
  effort: "high",
  state: "ended",
  alert: null,
  createdAt: 1,
  lastEventAt: 1,
  title: null,
  endReason: "other",
  claudeSessionId: "c1",
  lastMessage: null,
  branch: null,
  ...over,
});

describe("sessionsToResume", () => {
  const picked = (over: Partial<SessionMeta>, cutOff: string[], stoppedAt: number | null) =>
    sessionsToResume([row("mj-RIC-1", over)], new Set(cutOff), stoppedAt).length === 1;

  it.each<[string, Partial<SessionMeta>, string[], number | null]>([
    ["the reconcile ended", { endReason: "gone", lastEventAt: 5_000_000 }, ["mj-RIC-1"], STOPPED],
    ["the reconcile ended after a power cut", { endReason: "gone", lastEventAt: 5_000_000 }, ["mj-RIC-1"], null],
    ["ended `other` at the edge of the window", { lastEventAt: 940_000 }, [], STOPPED],
    ["ended `gone` at the edge of the window", { endReason: "gone", lastEventAt: 940_000 }, [], STOPPED],
    ["ended just after Mojito was told to stop", { lastEventAt: 1_000_400 }, [], STOPPED],
  ])("picks one %s", (_name, over, cutOff, stoppedAt) => {
    expect(picked(over, cutOff, stoppedAt)).toBe(true);
  });

  it.each<[string, Partial<SessionMeta>, string[], number | null]>([
    ["ended before the window", { lastEventAt: 939_999 }, [], STOPPED],
    ["ended earlier, with no stop time", { lastEventAt: 999_999 }, [], null],
    ["the human quit", { endReason: "exited", lastEventAt: 999_999 }, [], STOPPED],
    ["killed for memory", { endReason: "oom", lastEventAt: 999_999 }, [], STOPPED],
    ["that is a shell", { kind: "shell", endReason: "gone" }, ["mj-RIC-1"], STOPPED],
    ["with no conversation", { claudeSessionId: null, endReason: "gone" }, ["mj-RIC-1"], STOPPED],
    ["with no folder", { cwd: "", endReason: "gone" }, ["mj-RIC-1"], STOPPED],
    ["already live again", { state: "starting", endReason: null }, ["mj-RIC-1"], STOPPED],
  ])("leaves one %s", (_name, over, cutOff, stoppedAt) => {
    expect(picked(over, cutOff, stoppedAt)).toBe(false);
  });

  it("orders them oldest first", () => {
    const rows = [row("mj-A-1", { createdAt: 30 }), row("mj-B-1", { createdAt: 10 }), row("mj-C-1", { createdAt: 20 })];
    const picked = sessionsToResume(rows, new Set(rows.map((r) => r.id)), null);
    expect(picked.map((s) => s.id)).toEqual(["mj-B-1", "mj-C-1", "mj-A-1"]);
  });
});

describe("openRun and closeRun", () => {
  let settings: SettingsRepo;
  beforeEach(() => {
    settings = new SettingsRepo(openDb(":memory:"));
  });

  it("is a reboot only when the stored boot id differs", () => {
    expect(openRun(settings, "a")).toBeNull(); // first start
    closeRun(settings, 500);
    expect(openRun(settings, "a")).toBeNull(); // a plain restart
    expect(settings.lastRun()).toEqual({ bootId: "a", stoppedAt: null });
    closeRun(settings, 900);
    expect(openRun(settings, "b")).toEqual({ bootId: "a", stoppedAt: 900 });
    expect(settings.lastRun()).toEqual({ bootId: "b", stoppedAt: null });
  });

  it("keeps the stored id when this one cannot be read", () => {
    openRun(settings, "a");
    closeRun(settings, 500);
    expect(openRun(settings, null)).toBeNull();
    expect(settings.lastRun()).toEqual({ bootId: "a", stoppedAt: null });
  });

  it("stores nothing with no id at all", () => {
    expect(openRun(settings, null)).toBeNull();
    closeRun(settings, 500);
    expect(settings.lastRun()).toBeNull();
  });
});

describe("resumeAfterReboot", () => {
  const A = "mj-RIC-1";
  const B = "mj-RIC-2";
  const CUT_OFF = new Set([A, B]);

  function setup() {
    const db = openDb(":memory:");
    const settings = new SettingsRepo(db);
    const sessions = new SessionsRepo(db);
    settings.setLastRun({ bootId: "a", stoppedAt: STOPPED });
    sessions.insert(row(A, { createdAt: 1, endReason: "gone" }));
    sessions.insert(row(B, { createdAt: 2, endReason: "gone" }));
    const steps: string[] = [];
    const logs: string[] = [];
    let slept = 0;
    const started = (id: string): LaunchResult => ({ ok: true, session: sessions.patch(id, { state: "starting" })! });
    const resume = vi.fn(async (id: string): Promise<LaunchResult> => started(id));
    const deps: RebootResumeDeps = {
      settings,
      sessions,
      resume: async (id) => {
        steps.push(`resume ${id}`);
        return resume(id);
      },
      stopped: () => false,
      // By default a resumed session is up by the next look.
      sleep: async (ms) => {
        slept += ms;
        steps.push("sleep");
        for (const s of sessions.list()) if (s.state === "starting") sessions.patch(s.id, { state: "idle" });
      },
      log: (line) => logs.push(line),
    };
    return { deps, settings, sessions, resume, started, steps, logs, slept: () => slept };
  }

  it("resumes one at a time", async () => {
    const { deps, steps, logs } = setup();
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(steps.slice(0, 3)).toEqual([`resume ${A}`, "sleep", `resume ${B}`]);
    expect(logs).toEqual([`resume after reboot: ${A} resumed`, `resume after reboot: ${B} resumed`]);
  });

  it("gives up waiting after 30 s", async () => {
    const { deps, resume, started } = setup();
    let slept = 0;
    let before = -1;
    deps.sleep = async (ms) => void (slept += ms);
    resume.mockImplementation(async (id) => {
      if (id === B) before = slept;
      return started(id);
    });
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(before).toBe(START_WAIT_MS);
  });

  it("goes on after a refusal", async () => {
    const { deps, resume, started, logs } = setup();
    resume.mockImplementation(async (id) =>
      id === A ? { ok: false, status: 400, error: "session directory not found: /x" } : started(id),
    );
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(logs).toEqual([
      `resume after reboot: ${A} failed: session directory not found: /x`,
      `resume after reboot: ${B} resumed`,
    ]);
  });

  it("goes on after a crash", async () => {
    const { deps, resume, started, logs } = setup();
    resume.mockImplementation(async (id) => {
      if (id === A) throw new Error("tmux died");
      return started(id);
    });
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(logs).toEqual([`resume after reboot: ${A} failed: tmux died`, `resume after reboot: ${B} resumed`]);
  });

  it("skips one already live", async () => {
    const { deps, resume, started, logs } = setup();
    resume.mockImplementation(async (id) =>
      id === A ? { ok: false, status: 409, error: `session already exists: ${A}`, sessionId: A } : started(id),
    );
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(logs).toEqual([`resume after reboot: ${A} already live`, `resume after reboot: ${B} resumed`]);
  });

  it("goes on when a row is removed midway", async () => {
    const { deps, sessions, resume, started, steps } = setup();
    resume.mockImplementation(async (id) => {
      const result = started(id);
      if (id === A) sessions.remove(A);
      return result;
    });
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(steps.slice(0, 2)).toEqual([`resume ${A}`, `resume ${B}`]);
  });

  it("leaves one the human resumed and quit while the round ran", async () => {
    const { deps, sessions, resume, logs } = setup();
    const { sleep } = deps;
    deps.sleep = async (ms) => {
      sessions.insert(row(B, { createdAt: 5_000_000, lastEventAt: 5_000_900, endReason: "exited" }));
      await sleep(ms);
    };
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(resume.mock.calls).toEqual([[A]]);
    expect(logs[1]).toBe(`resume after reboot: ${B} skipped: it changed meanwhile`);
  });

  it("leaves one removed before its turn", async () => {
    const { deps, sessions, resume } = setup();
    const { sleep } = deps;
    deps.sleep = async (ms) => {
      sessions.remove(B);
      await sleep(ms);
    };
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(resume.mock.calls).toEqual([[A]]);
  });

  it("stops with Mojito, leaving the database alone", async () => {
    const { deps, sessions, resume } = setup();
    let stopped = false;
    const get = vi.spyOn(sessions, "get");
    deps.stopped = () => stopped;
    deps.sleep = async () => {
      stopped = true;
      get.mockClear();
    };
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(resume.mock.calls).toEqual([[A]]);
    expect(get).not.toHaveBeenCalled();
  });

  it("does nothing when switched off, and never catches up", async () => {
    const { deps, settings, resume } = setup();
    settings.set({ resumeAfterReboot: false });
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(settings.lastRun()).toEqual({ bootId: "b", stoppedAt: null });
    settings.set({ resumeAfterReboot: true });
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(resume).not.toHaveBeenCalled();
  });

  it("does nothing after a plain restart", async () => {
    const { deps, resume } = setup();
    await resumeAfterReboot(deps, "a", CUT_OFF);
    expect(resume).not.toHaveBeenCalled();
  });

  it("stores the new boot id before the first resume", async () => {
    const { deps, settings, resume, started } = setup();
    const seen: unknown[] = [];
    resume.mockImplementation(async (id) => {
      seen.push(settings.lastRun()?.bootId);
      return started(id);
    });
    await resumeAfterReboot(deps, "b", CUT_OFF);
    expect(seen).toEqual(["b", "b"]);
  });
});
