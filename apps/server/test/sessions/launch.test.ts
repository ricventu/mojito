import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLEAN_PROMPT, DEFAULT_COMMANDS, DEFAULT_PROMPTS, type LaunchFreeBody, type LaunchTicketBody, type MojitoEvent, type SessionMeta, type TicketSummary } from "@mojito/shared";
import type { ServerConfig } from "../../src/config";
import { openDb } from "../../src/db/db";
import { NotesRepo } from "../../src/db/notes";
import { ProjectsRepo } from "../../src/db/projects";
import { SessionsRepo } from "../../src/db/sessions";
import { EventBus } from "../../src/events/bus";
import { DuplicateSessionError, q } from "../../src/tmux/tmux";
import { buildHookSettings } from "../../src/sessions/hookSettings";
import { WORKTREE_INSTRUCTION, buildGitResolvePrompt, buildTicketPrompt } from "../../src/sessions/prompt";
import { STALL_GRACE_MS } from "../../src/sessions/startupStall";
import { launchCommand, launchFree, launchGitResolve, launchTicket, resumeSession, type LaunchDeps } from "../../src/sessions/launch";

const cfg: ServerConfig = {
  name: "box",
  peers: [],
  port: 3100,
  host: "0.0.0.0",
  token: "tok",
  linearApiKey: "key",
  stateDir: "/state",
  repoRoot: "/mojito",
  home: "/home/me",
};

const ticket = (identifier: string, project: string | null): TicketSummary => ({
  identifier,
  title: "t",
  url: `https://linear.app/x/issue/${identifier}`,
  statusName: "Todo",
  statusType: "unstarted",
  project,
  labels: [],
  assignedToMe: false,
});

function setup(over: Partial<LaunchDeps> = {}, opts: { stateDir?: string } = {}) {
  const db = openDb(":memory:");
  const sessions = new SessionsRepo(db);
  const notes = new NotesRepo(db);
  const projects = new ProjectsRepo(db);
  projects.upsert({ name: "Web", path: "/repo/web", teamKey: "RIC" });
  const bus = new EventBus();
  const events: MojitoEvent[] = [];
  bus.subscribe((e) => events.push(e));
  const cached = [ticket("RIC-1", "Web"), ticket("RIC-2", "Unmapped"), ticket("RIC-3", null)];
  const tickets = {
    find: vi.fn(async (id: string) => cached.find((t) => t.identifier === id) ?? null),
    refresh: vi.fn(async () => {}),
  };
  const linear = { setStatus: vi.fn(async () => {}), assignToMe: vi.fn(async () => {}) };
  const files = new Map<string, string>();
  const deps: LaunchDeps = {
    cfg: { ...cfg, stateDir: opts.stateDir ?? cfg.stateDir },
    sessions,
    notes,
    projects,
    bus,
    linear,
    tickets,
    newSession: vi.fn(async () => {}),
    hasSession: vi.fn(async () => true),
    exists: vi.fn(() => true),
    writeFile: vi.fn((path: string, data: string) => void files.set(path, data)),
    now: () => 1000,
    randomHex: () => "a1b2c3",
    prompts: () => DEFAULT_PROMPTS,
    ...over,
  };
  return { deps, sessions, notes, projects, events, tickets, linear, files };
}

const body = (over: Partial<LaunchTicketBody> = {}): LaunchTicketBody => ({
  kind: "ticket",
  ticket: "RIC-1",
  model: "opus",
  effort: "high",
  ...over,
});

const row = (over: Partial<SessionMeta>): SessionMeta => ({
  id: "mj-RIC-1",
  kind: "ticket",
  project: "Web",
  ticket: "RIC-1",
  cwd: "/repo/web",
  model: "sonnet",
  effort: "low",
  state: "running",
  alert: null,
  createdAt: 1,
  lastEventAt: 1,
  title: null,
  endReason: null,
  claudeSessionId: null,
  lastMessage: null,
  branch: null,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("launchTicket", () => {
  it("spawns claude in the project, records a starting row and writes Linear", async () => {
    const { deps, sessions, events, tickets, linear, files } = setup();
    const res = await launchTicket(body(), deps);

    const settingsPath = "/state/hooks/mj-RIC-1.json";
    const expected: SessionMeta = {
      id: "mj-RIC-1",
      kind: "ticket",
      project: "Web",
      ticket: "RIC-1",
      cwd: "/repo/web",
      model: "opus",
      effort: "high",
      state: "starting",
      alert: null,
      createdAt: 1000,
      lastEventAt: 1000,
      title: null,
      endReason: null,
      claudeSessionId: null,
      lastMessage: null,
      branch: null,
    };
    expect(res).toEqual({ ok: true, session: expected });
    expect(deps.newSession).toHaveBeenCalledTimes(1);
    expect(deps.newSession).toHaveBeenCalledWith(
      "mj-RIC-1",
      "/repo/web",
      `claude --model 'opus' --effort 'high' --settings '${settingsPath}' ${q(buildTicketPrompt("RIC-1"))}`,
    );
    expect(JSON.parse(files.get(settingsPath)!)).toEqual(buildHookSettings("mj-RIC-1", "http://127.0.0.1:3100", "tok", "/state/images/mj-RIC-1"));
    expect(sessions.get("mj-RIC-1")).toEqual(expected);
    expect(events).toEqual([{ type: "session.updated", session: expected }]);
    expect(linear.setStatus).toHaveBeenCalledWith("RIC-1", "In Progress");
    expect(linear.assignToMe).toHaveBeenCalledWith("RIC-1");
    expect(tickets.refresh).toHaveBeenCalled();
  });

  it("writes Linear only after the session exists", async () => {
    const order: string[] = [];
    const { deps } = setup({
      newSession: vi.fn(async () => void order.push("newSession")),
      linear: {
        setStatus: vi.fn(async () => void order.push("setStatus")),
        assignToMe: vi.fn(async () => void order.push("assignToMe")),
      },
    });
    await launchTicket(body(), deps);
    expect(order).toEqual(["newSession", "setStatus", "assignToMe"]);
  });

  it("passes the model, effort and ticket prompt to claude", async () => {
    const { deps } = setup();
    await launchTicket(body({ model: "sonnet", effort: "max" }), deps);
    const cmd = vi.mocked(deps.newSession).mock.calls[0][2];
    expect(cmd).toBe(
      `claude --model 'sonnet' --effort 'max' --settings '/state/hooks/mj-RIC-1.json' ${q(buildTicketPrompt("RIC-1"))}`,
    );
  });

  it("asks for a worktree in the prompt when the launch does", async () => {
    const { deps } = setup();
    await launchTicket(body({ worktree: true }), deps);
    const cmd = vi.mocked(deps.newSession).mock.calls[0][2];
    expect(cmd).toBe(`claude --model 'opus' --effort 'high' --settings '/state/hooks/mj-RIC-1.json' ${q(buildTicketPrompt("RIC-1", DEFAULT_PROMPTS.ticket, true))}`);
  });

  it("uses the ticket prompt from the settings as they are at launch", async () => {
    const { deps } = setup({ prompts: () => ({ ...DEFAULT_PROMPTS, ticket: "Work on {ticket}, it's urgent." }) });
    await launchTicket(body(), deps);
    const cmd = vi.mocked(deps.newSession).mock.calls[0][2];
    expect(cmd).toBe(`claude --model 'opus' --effort 'high' --settings '/state/hooks/mj-RIC-1.json' ${q("Work on RIC-1, it's urgent.")}`);
  });

  it("quotes an apostrophe in the settings path", async () => {
    const { deps } = setup({}, { stateDir: "/home/o'neil/state" });
    await launchTicket(body(), deps);
    const cmd = vi.mocked(deps.newSession).mock.calls[0][2];
    expect(cmd).toContain("--settings '/home/o'\\''neil/state/hooks/mj-RIC-1.json'");
  });

  it("still launches when Linear fails, with a warning", async () => {
    const { deps, sessions } = setup({
      linear: { setStatus: vi.fn(async () => { throw new Error("boom"); }), assignToMe: vi.fn(async () => {}) },
    });
    const res = await launchTicket(body(), deps);
    expect(res).toMatchObject({ ok: true, warning: "Linear status not updated: boom" });
    expect(deps.linear.assignToMe).toHaveBeenCalledWith("RIC-1");
    expect(sessions.get("mj-RIC-1")?.state).toBe("starting");
  });

  it("does not fail the launch on a refresh that rejects", async () => {
    const { deps } = setup();
    vi.mocked(deps.tickets.refresh).mockRejectedValueOnce(new Error("down"));
    const res = await launchTicket(body(), deps);
    expect(res.ok).toBe(true);
  });

  it("rejects an invalid ticket id before building any command", async () => {
    const { deps } = setup();
    const res = await launchTicket(body({ ticket: "RIC-1'; rm -rf ~" }), deps);
    expect(res).toEqual({ ok: false, status: 400, error: "invalid ticket id: RIC-1'; rm -rf ~" });
    expect(deps.newSession).not.toHaveBeenCalled();
    expect(deps.writeFile).not.toHaveBeenCalled();
  });

  it("answers 404 for a ticket the cache does not know", async () => {
    const { deps } = setup();
    expect(await launchTicket(body({ ticket: "RIC-9" }), deps)).toEqual({ ok: false, status: 404, error: "ticket not found: RIC-9" });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("answers 400 for a ticket whose project is not mapped", async () => {
    const { deps } = setup();
    expect(await launchTicket(body({ ticket: "RIC-2" }), deps)).toEqual({ ok: false, status: 400, error: "project not mapped: Unmapped" });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("answers 400 for a ticket with no project", async () => {
    const { deps } = setup();
    expect(await launchTicket(body({ ticket: "RIC-3" }), deps)).toEqual({ ok: false, status: 400, error: "ticket has no project: RIC-3" });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("answers 400 for a relative project path even when it resolves locally", async () => {
    const { deps, projects } = setup();
    projects.upsert({ name: "Web", path: "repo/web", teamKey: "RIC" });
    expect(await launchTicket(body(), deps)).toEqual({ ok: false, status: 400, error: "project path not found: repo/web" });
    expect(deps.newSession).not.toHaveBeenCalled();
    expect(deps.writeFile).not.toHaveBeenCalled();
  });

  it("launches in a project path under the home directory, recording it expanded", async () => {
    const { deps, projects } = setup();
    projects.upsert({ name: "Web", path: "~/repo/web", teamKey: "RIC" });
    const res = await launchTicket(body(), deps);
    expect(res).toMatchObject({ ok: true, session: { cwd: "/home/me/repo/web" } });
    expect(deps.exists).toHaveBeenCalledWith("/home/me/repo/web");
    expect(vi.mocked(deps.newSession).mock.calls[0][1]).toBe("/home/me/repo/web");
  });

  it("answers 400 for a project path that does not exist, and opens no tmux", async () => {
    const { deps, sessions, linear } = setup({ exists: vi.fn(() => false) });
    expect(await launchTicket(body(), deps)).toEqual({ ok: false, status: 400, error: "project path not found: /repo/web" });
    expect(deps.exists).toHaveBeenCalledWith("/repo/web");
    expect(deps.newSession).not.toHaveBeenCalled();
    expect(sessions.get("mj-RIC-1")).toBeNull();
    expect(linear.setStatus).not.toHaveBeenCalled();
  });

  it("answers 409 with the session id when the ticket already has a live session", async () => {
    const { deps, sessions } = setup();
    sessions.insert(row({ state: "running" }));
    expect(await launchTicket(body(), deps)).toEqual({
      ok: false,
      status: 409,
      error: "session already exists: mj-RIC-1",
      sessionId: "mj-RIC-1",
    });
    expect(deps.hasSession).toHaveBeenCalledWith("mj-RIC-1");
    expect(deps.newSession).not.toHaveBeenCalled();
    expect(sessions.get("mj-RIC-1")?.model).toBe("sonnet");
  });

  it("ends a live row whose tmux is gone and launches", async () => {
    const { deps, sessions, events } = setup({ hasSession: vi.fn(async () => false) });
    sessions.insert(row({ state: "idle" }));
    const res = await launchTicket(body(), deps);
    expect(res.ok).toBe(true);
    expect(events[0]).toEqual({ type: "session.updated", session: row({ state: "ended", endReason: "gone" }) });
    expect(deps.newSession).toHaveBeenCalledTimes(1);
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "starting", model: "opus", createdAt: 1000 });
  });

  it("answers 409 when tmux reports the name taken, and inserts no row", async () => {
    const { deps, sessions, linear, events } = setup({
      newSession: vi.fn(async (name: string) => { throw new DuplicateSessionError(name); }),
    });
    expect(await launchTicket(body(), deps)).toEqual({
      ok: false,
      status: 409,
      error: "session already exists: mj-RIC-1",
      sessionId: "mj-RIC-1",
    });
    expect(sessions.get("mj-RIC-1")).toBeNull();
    expect(events).toEqual([]);
    expect(linear.setStatus).not.toHaveBeenCalled();
  });

  it("propagates any other tmux failure and releases the lock", async () => {
    const newSession = vi.fn().mockRejectedValueOnce(new Error("no server")).mockResolvedValue(undefined);
    const { deps, sessions } = setup({ newSession });
    await expect(launchTicket(body(), deps)).rejects.toThrow("no server");
    expect(sessions.get("mj-RIC-1")).toBeNull();
    expect((await launchTicket(body(), deps)).ok).toBe(true);
  });

  it("lets exactly one of two concurrent launches through", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { deps, sessions } = setup({ newSession: vi.fn(() => gate) });
    const a = launchTicket(body(), deps);
    const b = launchTicket(body(), deps);
    release();
    const results = await Promise.all([a, b]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, status: 409, error: "session already exists: mj-RIC-1", sessionId: "mj-RIC-1" },
    ]);
    expect(deps.newSession).toHaveBeenCalledTimes(1);
    expect(sessions.list()).toHaveLength(1);
  });

  it("replaces an ended row for the same id", async () => {
    const { deps, sessions } = setup();
    sessions.insert(row({ state: "ended", lastMessage: "old" }));
    const res = await launchTicket(body(), deps);
    expect(res.ok).toBe(true);
    expect(deps.hasSession).not.toHaveBeenCalled();
    expect(sessions.list()).toHaveLength(1);
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "starting", model: "opus", effort: "high", createdAt: 1000, lastMessage: null });
  });

  it("arms the startup stall watch", async () => {
    const { deps, sessions } = setup();
    await launchTicket(body(), deps);
    await vi.advanceTimersByTimeAsync(STALL_GRACE_MS);
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "needs-input", alert: "open the terminal and answer" });
  });
});

describe("launchFree", () => {
  const free = (over: Partial<LaunchFreeBody>): LaunchFreeBody =>
    ({ kind: "claude", project: "Web", model: "opus", effort: "high", ...over }) as LaunchFreeBody;

  it("opens a claude session in a project without a prompt", async () => {
    const { deps, sessions, events, files, linear } = setup();
    const res = await launchFree(free({}), deps);
    const expected: SessionMeta = {
      id: "mj-web-a1b2c3",
      kind: "claude",
      project: "Web",
      ticket: null,
      cwd: "/repo/web",
      model: "opus",
      effort: "high",
      state: "starting",
      alert: null,
      createdAt: 1000,
      lastEventAt: 1000,
      title: null,
      endReason: null,
      claudeSessionId: null,
      lastMessage: null,
      branch: null,
    };
    expect(res).toEqual({ ok: true, session: expected });
    const settingsPath = "/state/hooks/mj-web-a1b2c3.json";
    expect(deps.newSession).toHaveBeenCalledWith(
      "mj-web-a1b2c3",
      "/repo/web",
      `claude --model 'opus' --effort 'high' --settings '${settingsPath}'`,
    );
    expect(JSON.parse(files.get(settingsPath)!)).toEqual(buildHookSettings("mj-web-a1b2c3", "http://127.0.0.1:3100", "tok", "/state/images/mj-web-a1b2c3"));
    expect(sessions.get("mj-web-a1b2c3")).toEqual(expected);
    expect(events).toEqual([{ type: "session.updated", session: expected }]);
    expect(linear.setStatus).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(STALL_GRACE_MS);
    expect(sessions.get("mj-web-a1b2c3")?.state).toBe("needs-input");
  });

  it("slugs the project name", async () => {
    const { deps, projects } = setup();
    projects.upsert({ name: "My App.v2", path: "/repo/app", teamKey: "RIC" });
    const res = await launchFree(free({ project: "My App.v2" }), deps);
    expect(res).toMatchObject({ ok: true, session: { id: "mj-my-app-v2-a1b2c3", cwd: "/repo/app" } });
  });

  it("opens in a project path under the home directory", async () => {
    const { deps, projects } = setup();
    projects.upsert({ name: "Home", path: "~/repo/home", teamKey: "RIC" });
    const res = await launchFree(free({ kind: "shell", project: "Home" }), deps);
    expect(res).toMatchObject({ ok: true, session: { cwd: "/home/me/repo/home" } });
    expect(vi.mocked(deps.newSession).mock.calls[0][1]).toBe("/home/me/repo/home");
  });

  it("opens a General session in the home directory", async () => {
    const { deps } = setup();
    const res = await launchFree(free({ project: null }), deps);
    expect(res).toMatchObject({ ok: true, session: { id: "mj-general-a1b2c3", project: null, cwd: "/home/me" } });
    expect(vi.mocked(deps.newSession).mock.calls[0][1]).toBe("/home/me");
  });

  it("opens a shell running from the start, with no hooks and no stall watch", async () => {
    const { deps, sessions } = setup();
    const res = await launchFree(free({ kind: "shell" }), deps);
    expect(res).toMatchObject({ ok: true, session: { kind: "shell", state: "running", model: null, effort: null } });
    expect(deps.newSession).toHaveBeenCalledWith("mj-web-a1b2c3", "/repo/web", 'exec "${SHELL:-/bin/bash}" -l');
    expect(deps.writeFile).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(sessions.get("mj-web-a1b2c3")?.state).toBe("running");
  });

  it("answers 400 for an unmapped project", async () => {
    const { deps } = setup();
    expect(await launchFree(free({ project: "Nope" }), deps)).toEqual({ ok: false, status: 400, error: "project not mapped: Nope" });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("answers 400 for a directory that does not exist", async () => {
    const { deps } = setup({ exists: vi.fn(() => false) });
    expect(await launchFree(free({ project: null }), deps)).toEqual({ ok: false, status: 400, error: "project path not found: /home/me" });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("answers 400 for a relative project path even when it resolves locally", async () => {
    const { deps, projects } = setup();
    projects.upsert({ name: "Rel", path: "./rel", teamKey: "RIC" });
    for (const kind of ["claude", "shell"] as const) {
      expect(await launchFree(free({ kind, project: "Rel" }), deps)).toEqual({ ok: false, status: 400, error: "project path not found: ./rel" });
    }
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("answers 400 for a claude session without model or effort", async () => {
    const { deps } = setup();
    const res = await launchFree({ kind: "claude", project: null } as LaunchFreeBody, deps);
    expect(res).toEqual({ ok: false, status: 400, error: "model and effort are required for a claude session" });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("answers 409 when tmux reports the name taken", async () => {
    const { deps, sessions } = setup({ newSession: vi.fn(async (n: string) => { throw new DuplicateSessionError(n); }) });
    expect(await launchFree(free({}), deps)).toEqual({
      ok: false,
      status: 409,
      error: "session already exists: mj-web-a1b2c3",
      sessionId: "mj-web-a1b2c3",
    });
    expect(sessions.list()).toEqual([]);
  });
});

describe("launchGitResolve", () => {
  const conflict = { status: "conflict" as const, branch: "main", upstream: "origin/main", reason: "conflicts in a.txt" };
  const req = { project: "Web", op: "pull" as const, conflict };

  it("opens the project's git session on opus/xhigh with the resolve prompt", async () => {
    const { deps, sessions, events } = setup();
    const res = await launchGitResolve(req, deps);
    const expected: SessionMeta = {
      id: "mj-web-git",
      kind: "claude",
      project: "Web",
      ticket: null,
      cwd: "/repo/web",
      model: "opus",
      effort: "xhigh",
      state: "starting",
      alert: null,
      createdAt: 1000,
      lastEventAt: 1000,
      title: null,
      endReason: null,
      claudeSessionId: null,
      lastMessage: null,
      branch: null,
    };
    expect(res).toEqual({ ok: true, session: expected, alreadyOpen: false });
    expect(deps.newSession).toHaveBeenCalledWith(
      "mj-web-git",
      "/repo/web",
      `claude --model 'opus' --effort 'xhigh' --settings '/state/hooks/mj-web-git.json' ${q(buildGitResolvePrompt("pull", conflict))}`,
    );
    expect(sessions.get("mj-web-git")).toEqual(expected);
    expect(events).toEqual([{ type: "session.updated", session: expected }]);
  });

  it("answers the live git session instead of opening a second one", async () => {
    const { deps, sessions } = setup();
    const live = row({ id: "mj-web-git", kind: "claude", ticket: null, state: "idle" });
    sessions.insert(live);
    expect(await launchGitResolve(req, deps)).toEqual({ ok: true, session: live, alreadyOpen: true });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("ends a row whose tmux is gone and opens the session afresh", async () => {
    const { deps, sessions } = setup({ hasSession: vi.fn(async () => false) });
    sessions.insert(row({ id: "mj-web-git", kind: "claude", ticket: null, state: "idle" }));
    const res = await launchGitResolve(req, deps);
    expect(res).toMatchObject({ ok: true, alreadyOpen: false, session: { state: "starting" } });
    expect(deps.newSession).toHaveBeenCalledTimes(1);
  });

  it("refuses an unmapped project", async () => {
    const { deps } = setup();
    expect(await launchGitResolve({ ...req, project: "Nope" }, deps)).toEqual({ ok: false, status: 400, error: "project not mapped: Nope" });
  });
});

const CLEAN = DEFAULT_COMMANDS[0];
const launchClean = (project: string, deps: LaunchDeps) => launchCommand(project, CLEAN, deps);

describe("launchCommand (Clean)", () => {
  it("opens the project's clean session on sonnet/high with the clean prompt", async () => {
    const { deps, sessions, events } = setup();
    const res = await launchClean("Web", deps);
    const expected: SessionMeta = {
      id: "mj-web-clean",
      kind: "claude",
      project: "Web",
      ticket: null,
      cwd: "/repo/web",
      model: "sonnet",
      effort: "high",
      state: "starting",
      alert: null,
      createdAt: 1000,
      lastEventAt: 1000,
      title: null,
      endReason: null,
      claudeSessionId: null,
      lastMessage: null,
      branch: null,
    };
    expect(res).toEqual({ ok: true, session: expected, alreadyOpen: false });
    expect(deps.newSession).toHaveBeenCalledWith(
      "mj-web-clean",
      "/repo/web",
      `claude --model 'sonnet' --effort 'high' --settings '/state/hooks/mj-web-clean.json' ${q(CLEAN_PROMPT)}`,
    );
    expect(sessions.get("mj-web-clean")).toEqual(expected);
    expect(events).toEqual([{ type: "session.updated", session: expected }]);
  });

  it("answers the live clean session instead of opening a second one", async () => {
    const { deps, sessions } = setup();
    const live = row({ id: "mj-web-clean", kind: "claude", ticket: null, state: "idle" });
    sessions.insert(live);
    expect(await launchClean("Web", deps)).toEqual({ ok: true, session: live, alreadyOpen: true });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("opens afresh over an ended clean session", async () => {
    const { deps, sessions } = setup();
    sessions.insert(row({ id: "mj-web-clean", kind: "claude", ticket: null, state: "ended", endReason: "exited" }));
    const res = await launchClean("Web", deps);
    expect(res).toMatchObject({ ok: true, alreadyOpen: false, session: { state: "starting", endReason: null } });
    expect(deps.newSession).toHaveBeenCalledTimes(1);
  });

  it("runs a custom command under its own id with its own model and prompt", async () => {
    const { deps } = setup();
    const cmd = { ...CLEAN, id: "cmd-a1b2c3", name: "Lint", prompt: "run lint", model: "opus" as const, effort: "low" as const };
    const res = await launchCommand("Web", cmd, deps);
    expect(res).toMatchObject({ ok: true, alreadyOpen: false, session: { id: "mj-web-cmd-a1b2c3", model: "opus", effort: "low" } });
    expect(deps.newSession).toHaveBeenCalledWith("mj-web-cmd-a1b2c3", "/repo/web", expect.stringMatching(/ 'run lint'$/));
  });

  it("ends the prompt with the worktree instruction when the run asks for one (RIC-622)", async () => {
    const { deps } = setup();
    const cmd = { ...CLEAN, id: "cmd-a1b2c3", prompt: "run lint", worktree: true };
    await launchCommand("Web", cmd, deps);
    const command = vi.mocked(deps.newSession).mock.calls[0][2];
    expect(command.endsWith(` ${q(`run lint\n${WORKTREE_INSTRUCTION}`)}`)).toBe(true);
  });

  it("refuses a live row that is not this command's", async () => {
    const { deps, sessions } = setup();
    sessions.insert(row({ id: "mj-web-clean", kind: "claude", ticket: null, project: "Web-clean", state: "idle" }));
    expect(await launchClean("Web", deps)).toEqual({ ok: false, status: 409, error: "another session holds mj-web-clean", sessionId: "mj-web-clean" });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("refuses an unmapped project and a missing path", async () => {
    const { deps } = setup();
    expect(await launchClean("Nope", deps)).toEqual({ ok: false, status: 400, error: "project not mapped: Nope" });
    const gone = setup({ exists: vi.fn(() => false) });
    expect(await launchClean("Web", gone.deps)).toEqual({ ok: false, status: 400, error: "project path not found: /repo/web" });
  });
});

describe("resumeSession", () => {
  const SID = "5739e507-0697-4ba0-b5c7-60239b8c95a3";
  const ended = (over: Partial<SessionMeta> = {}) =>
    row({ state: "ended", endReason: "oom", claudeSessionId: SID, title: "webapp26", lastMessage: "Shall I go on?", ...over });

  it("starts claude on its own conversation under the same id, from the session's directory", async () => {
    const { deps, sessions, events, linear, files } = setup();
    sessions.insert(ended());
    const res = await resumeSession("mj-RIC-1", deps);
    expect(res.ok).toBe(true);
    const settingsPath = "/state/hooks/mj-RIC-1.json";
    expect(deps.newSession).toHaveBeenCalledWith(
      "mj-RIC-1",
      "/repo/web",
      `claude --model ${q("sonnet")} --effort ${q("low")} --settings ${q(settingsPath)} --resume ${q(SID)}`,
    );
    expect(files.get(settingsPath)).toBe(JSON.stringify(buildHookSettings("mj-RIC-1", "http://127.0.0.1:3100", "tok", "/state/images/mj-RIC-1")));
    const after = sessions.get("mj-RIC-1");
    expect(after).toEqual(
      ended({ state: "starting", endReason: null, alert: null, createdAt: 1000, lastEventAt: 1000 }),
    );
    expect(events).toEqual([{ type: "session.updated", session: after }]);
    // The ticket stays where the human left it.
    expect(linear.setStatus).not.toHaveBeenCalled();
    expect(linear.assignToMe).not.toHaveBeenCalled();
  });

  it("leaves model and effort to claude for an adopted row that knows neither", async () => {
    const { deps, sessions } = setup();
    sessions.insert(ended({ model: null, effort: null }));
    await resumeSession("mj-RIC-1", deps);
    expect(deps.newSession).toHaveBeenCalledWith(
      "mj-RIC-1",
      "/repo/web",
      `claude --settings ${q("/state/hooks/mj-RIC-1.json")} --resume ${q(SID)}`,
    );
  });

  it("refuses what has nothing to resume, and a live session", async () => {
    const { deps, sessions } = setup();
    expect(await resumeSession("mj-RIC-1", deps)).toMatchObject({ ok: false, status: 404 });
    sessions.insert(ended({ id: "mj-shell-a1b2c3", kind: "shell", ticket: null }));
    expect(await resumeSession("mj-shell-a1b2c3", deps)).toMatchObject({ ok: false, status: 400 });
    sessions.insert(ended({ claudeSessionId: null }));
    expect(await resumeSession("mj-RIC-1", deps)).toMatchObject({ ok: false, status: 409 });
    sessions.insert(ended({ state: "idle", endReason: null }));
    expect(await resumeSession("mj-RIC-1", deps)).toMatchObject({ ok: false, status: 409, sessionId: "mj-RIC-1" });
    sessions.insert(ended({ cwd: "" }));
    expect(await resumeSession("mj-RIC-1", deps)).toMatchObject({ ok: false, status: 400 });
    expect(deps.newSession).not.toHaveBeenCalled();
  });

  it("resumes a row that outlived its tmux, ending it first", async () => {
    const { deps, sessions, events } = setup({ hasSession: vi.fn(async () => false) });
    sessions.insert(ended({ state: "running", endReason: null }));
    const res = await resumeSession("mj-RIC-1", deps);
    expect(res.ok).toBe(true);
    expect(events[0]).toMatchObject({ session: { state: "ended", endReason: "gone" } });
    expect(sessions.get("mj-RIC-1")?.state).toBe("starting");
  });

  it("answers a double tap with one resume and one 409", async () => {
    const { deps, sessions } = setup();
    sessions.insert(ended());
    const [a, b] = await Promise.all([resumeSession("mj-RIC-1", deps), resumeSession("mj-RIC-1", deps)]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(deps.newSession).toHaveBeenCalledTimes(1);
  });
});

describe("notes across launches", () => {
  const note = (id: string, sessionId: string) => ({ id, sessionId, kind: "text" as const, text: id, createdAt: "2026-12-04T10:00:00.000Z" });
  const changed = (events: MojitoEvent[]) => events.filter((e) => e.type === "notes.changed");

  it("clears the notes of an ended ticket session on a fresh launch", async () => {
    const { deps, sessions, notes, events } = setup();
    sessions.insert(row({ state: "ended" }));
    notes.insert(note("note-00000001", "mj-RIC-1"));
    notes.insert(note("note-00000002", "mj-RIC-1"));
    expect((await launchTicket(body(), deps)).ok).toBe(true);
    expect(notes.list("mj-RIC-1")).toEqual([]);
    expect(changed(events)).toEqual([{ type: "notes.changed", sessionId: "mj-RIC-1" }]);
  });

  it("clears the notes of a command session", async () => {
    const { deps, sessions, notes } = setup();
    sessions.insert(row({ id: "mj-web-clean", kind: "claude", ticket: null, state: "ended" }));
    notes.insert(note("note-00000001", "mj-web-clean"));
    expect((await launchClean("Web", deps)).ok).toBe(true);
    expect(notes.list("mj-web-clean")).toEqual([]);
  });

  it("clears the notes of a git session", async () => {
    const { deps, sessions, notes } = setup();
    sessions.insert(row({ id: "mj-web-git", kind: "claude", ticket: null, state: "ended" }));
    notes.insert(note("note-00000001", "mj-web-git"));
    const conflict = { status: "conflict" as const, branch: "main", upstream: "origin/main", reason: "conflicts in a.txt" };
    expect((await launchGitResolve({ project: "Web", op: "pull", conflict }, deps)).ok).toBe(true);
    expect(notes.list("mj-web-git")).toEqual([]);
  });

  it("keeps the notes on resume", async () => {
    const { deps, sessions, notes, events } = setup();
    sessions.insert(row({ state: "ended", endReason: "oom", claudeSessionId: "5739e507-0697-4ba0-b5c7-60239b8c95a3" }));
    notes.insert(note("note-00000001", "mj-RIC-1"));
    notes.insert(note("note-00000002", "mj-RIC-1"));
    expect((await resumeSession("mj-RIC-1", deps)).ok).toBe(true);
    expect(notes.list("mj-RIC-1")).toHaveLength(2);
    expect(changed(events)).toEqual([]);
  });

  it("emits no notes.changed when a fresh launch had no notes", async () => {
    const { deps, events } = setup();
    expect((await launchTicket(body(), deps)).ok).toBe(true);
    expect(changed(events)).toEqual([]);
  });
});
