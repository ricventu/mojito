import { describe, expect, it, vi } from "vitest";
import type { MojitoEvent, SessionMeta } from "@mojito/shared";
import { openDb } from "../../src/db/db";
import { SessionsRepo } from "../../src/db/sessions";
import { EventBus } from "../../src/events/bus";
import type { TicketCache } from "../../src/tickets/cache";
import { handleHook, kindFromId } from "../../src/sessions/hooks";

const meta = (over: Partial<SessionMeta> = {}): SessionMeta => ({
  id: "mj-RIC-1",
  kind: "ticket",
  project: "Web",
  ticket: "RIC-1",
  cwd: "/repo/web",
  model: "opus",
  effort: "high",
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

function setup(row?: SessionMeta) {
  const sessions = new SessionsRepo(openDb(":memory:"));
  if (row) sessions.insert(row);
  const bus = new EventBus();
  const events: MojitoEvent[] = [];
  bus.subscribe((e) => events.push(e));
  const refresh = vi.fn(() => Promise.resolve());
  const tickets = { refresh } as unknown as TicketCache;
  const deps = { sessions, bus, tickets, now: () => 500 };
  return { sessions, events, refresh, deps };
}

describe("kindFromId", () => {
  it("reads a ticket id off the name", () => {
    expect(kindFromId("mj-RIC-12")).toBe("ticket");
    expect(kindFromId("mj-AB2-7")).toBe("ticket");
  });
  it("calls anything else claude", () => {
    expect(kindFromId("mj-web-ab12cd")).toBe("claude");
    expect(kindFromId("mj-general-ab12cd")).toBe("claude");
    expect(kindFromId("mj-RIC-12-extra")).toBe("claude");
    expect(kindFromId("mj-ric-12")).toBe("claude");
  });
});

describe("handleHook", () => {
  it("ignores an unknown id without throwing or emitting", () => {
    const { events, refresh, deps } = setup();
    expect(() => handleHook("mj-x", "Stop", deps)).not.toThrow();
    expect(events).toEqual([]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("ignores an unknown event", () => {
    const { sessions, events, deps } = setup(meta());
    handleHook("mj-RIC-1", "Bogus", deps);
    expect(sessions.get("mj-RIC-1")).toEqual(meta());
    expect(events).toEqual([]);
  });

  it("patches state, alert and lastEventAt and emits the patched row", () => {
    const { sessions, events, deps } = setup(meta());
    handleHook("mj-RIC-1", "PermissionRequest", deps);
    const row = sessions.get("mj-RIC-1");
    expect(row).toMatchObject({ state: "needs-input", alert: "claude is asking for a permission", lastEventAt: 500 });
    expect(events).toEqual([{ type: "session.updated", session: row }]);
  });

  it("clears the alert when the session resumes", () => {
    const { sessions, deps } = setup(meta({ state: "needs-input", alert: "claude is waiting for you" }));
    handleHook("mj-RIC-1", "PostToolUse", deps);
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "running", alert: null });
  });

  it("refreshes lastEventAt without emitting when nothing visible changed", () => {
    const { sessions, events, deps } = setup(meta());
    handleHook("mj-RIC-1", "PostToolUse", deps);
    expect(sessions.get("mj-RIC-1")?.lastEventAt).toBe(500);
    expect(events).toEqual([]);
  });

  // Hooks never revive an ended row; only the boot-time reconcile does, on a live tmux.
  it("never revives an ended session", () => {
    const { sessions, events, deps } = setup(meta({ state: "ended", lastEventAt: 7 }));
    handleHook("mj-RIC-1", "SessionStart", deps, { source: "startup" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "ended", lastEventAt: 7 });
    expect(events).toEqual([]);
  });

  it("records why a SessionEnd ended the session", () => {
    const { sessions, deps } = setup(meta());
    handleHook("mj-RIC-1", "SessionEnd", deps, { hook_event_name: "SessionEnd", reason: "prompt_input_exit" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "ended", endReason: "exited" });
    const other = setup(meta());
    handleHook("mj-RIC-1", "SessionEnd", other.deps, { hook_event_name: "SessionEnd", reason: "other" });
    expect(other.sessions.get("mj-RIC-1")).toMatchObject({ state: "ended", endReason: "other" });
  });

  it("keeps a session running when its turn stops with a background agent at work", () => {
    const { sessions, events, deps } = setup(meta());
    const agent = { id: "a1", type: "subagent", status: "running", agent_type: "general-purpose" };
    handleHook("mj-RIC-1", "Stop", deps, { hook_event_name: "Stop", background_tasks: [agent] });
    expect(sessions.get("mj-RIC-1")?.state).toBe("running");
    expect(events).toEqual([]);
    // Its report starts the next turn; the Stop after it, with nothing left, is idle.
    handleHook("mj-RIC-1", "UserPromptSubmit", deps, { hook_event_name: "UserPromptSubmit" });
    handleHook("mj-RIC-1", "Stop", deps, { hook_event_name: "Stop", background_tasks: [] });
    expect(sessions.get("mj-RIC-1")?.state).toBe("idle");
  });

  it("keeps claude's conversation id, and tells the clients when it changes", () => {
    const { sessions, events, deps } = setup(meta({ state: "running" }));
    handleHook("mj-RIC-1", "PostToolUse", deps, { session_id: "aaaa-1" });
    expect(sessions.get("mj-RIC-1")?.claudeSessionId).toBe("aaaa-1");
    expect(events).toHaveLength(1);
    handleHook("mj-RIC-1", "PostToolUse", deps, { session_id: "aaaa-1" });
    expect(events).toHaveLength(1);
    // A /clear's SessionStart carries the new conversation.
    handleHook("mj-RIC-1", "SessionStart", deps, { source: "clear", session_id: "bbbb-2" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "idle", claudeSessionId: "bbbb-2" });
    // Anything that is no plain id is not kept: it is handed to a shell command later.
    handleHook("mj-RIC-1", "PostToolUse", deps, { session_id: "-x; rm -rf ~" });
    expect(sessions.get("mj-RIC-1")?.claudeSessionId).toBe("bbbb-2");
  });

  it("a resumed claude waits at its prompt: idle", () => {
    const { sessions, deps } = setup(meta({ state: "starting" }));
    handleHook("mj-RIC-1", "SessionStart", deps, { source: "resume", session_id: "aaaa-1" });
    expect(sessions.get("mj-RIC-1")?.state).toBe("idle");
  });

  // `/clear` is SessionEnd (reason "clear") then SessionStart, in the same live claude.
  it("ignores the SessionEnd a /clear fires, and the SessionStart after it leaves the session idle", () => {
    const { sessions, events, deps } = setup(meta({ state: "running", lastEventAt: 7 }));
    handleHook("mj-RIC-1", "SessionEnd", deps, { hook_event_name: "SessionEnd", reason: "clear" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "running", lastEventAt: 7 });
    expect(events).toEqual([]);
    handleHook("mj-RIC-1", "SessionStart", deps, { hook_event_name: "SessionStart", source: "clear" });
    expect(sessions.get("mj-RIC-1")?.state).toBe("idle");
  });

  // `/resume` is SessionEnd (reason "resume") then SessionStart with the conversation picked, in
  // the same live claude (verified on 2.1.318). Ended, the row refused uploads and every later hook.
  it("stays live through a /resume and follows the conversation it moved to", () => {
    const { sessions, events, deps } = setup(meta({ state: "idle", claudeSessionId: "first", lastEventAt: 7 }));
    handleHook("mj-RIC-1", "SessionEnd", deps, { hook_event_name: "SessionEnd", reason: "resume", session_id: "first" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "idle", endReason: null, lastEventAt: 7 });
    expect(events).toEqual([]);
    handleHook("mj-RIC-1", "SessionStart", deps, { hook_event_name: "SessionStart", source: "resume", session_id: "picked" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "idle", claudeSessionId: "picked" });
  });

  it("ignores an idle_prompt Notification: a finished session stays idle, not amber", () => {
    const { sessions, events, deps } = setup(meta({ state: "idle", lastEventAt: 7 }));
    handleHook("mj-RIC-1", "Notification", deps, { notification_type: "idle_prompt", message: "waiting" });
    handleHook("mj-RIC-1", "Notification", deps, { notification_type: "auth_success", message: "ok" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "idle", alert: null, lastEventAt: 7 });
    expect(events).toEqual([]);
  });

  it.each([
    ["a permission prompt", { notification_type: "permission_prompt" }],
    ["an elicitation dialog", { notification_type: "elicitation_dialog" }],
    ["no body", undefined],
  ])("turns a Notification for %s into needs-input", (_label, body) => {
    const { sessions, deps } = setup(meta({ state: "idle" }));
    handleHook("mj-RIC-1", "Notification", deps, body);
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "needs-input", alert: "claude is waiting for you" });
  });

  it.each([
    ["any other reason", { reason: "prompt_input_exit" }],
    ["no body", undefined],
    ["a body that is not an object", "garbage"],
    ["a mistyped reason", { reason: 42 }],
  ])("still ends the session on a SessionEnd with %s", (_label, body) => {
    const { sessions, deps } = setup(meta());
    handleHook("mj-RIC-1", "SessionEnd", deps, body);
    expect(sessions.get("mj-RIC-1")?.state).toBe("ended");
  });

  it("refreshes the board when a ticket session stops", () => {
    const { sessions, refresh, deps } = setup(meta());
    handleHook("mj-RIC-1", "Stop", deps);
    expect(sessions.get("mj-RIC-1")?.state).toBe("idle");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh for a non-ticket session or a non-Stop event", () => {
    const free = setup(meta({ id: "mj-web-aa11bb", kind: "claude", ticket: null }));
    handleHook("mj-web-aa11bb", "Stop", free.deps);
    expect(free.refresh).not.toHaveBeenCalled();
    const ticket = setup(meta());
    handleHook("mj-RIC-1", "Notification", ticket.deps);
    expect(ticket.refresh).not.toHaveBeenCalled();
  });

  it("keeps the end of claude's closing message and tells the clients", () => {
    const { sessions, events, deps } = setup(meta());
    handleHook("mj-RIC-1", "Stop", deps, { last_assistant_message: "Done.\n\nWhich one do you want?" });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "idle", lastMessage: "Done. Which one do you want?" });
    expect(events).toHaveLength(1);
  });

  it("drops it when the next turn starts: the human has answered it (RIC-672)", () => {
    const { sessions, events, deps } = setup(meta({ lastMessage: "Ready?" }));
    handleHook("mj-RIC-1", "UserPromptSubmit", deps);
    expect(sessions.get("mj-RIC-1")?.lastMessage).toBeNull();
    expect(events).toHaveLength(1);
  });

  it("keeps the turn's own when a Stop carries none", () => {
    const { sessions, deps } = setup(meta({ lastMessage: "Checking." }));
    handleHook("mj-RIC-1", "Stop", deps, {});
    expect(sessions.get("mj-RIC-1")?.lastMessage).toBe("Checking.");
  });

  it("records it from a Stop that leaves a background agent at work", () => {
    const { sessions, events, deps } = setup(meta());
    const background_tasks = [{ id: "a1", type: "subagent", status: "running" }];
    handleHook("mj-RIC-1", "Stop", deps, { background_tasks, last_assistant_message: "Checking." });
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "running", lastMessage: "Checking." });
    expect(events).toHaveLength(1);
  });

  it.each([
    ["a /clear", { source: "clear", session_id: "b" }, null],
    ["a /resume of another conversation", { source: "resume", session_id: "b" }, null],
    ["its own conversation resumed", { source: "resume", session_id: "a" }, "Ready?"],
  ])("after %s", (_label, body, expected) => {
    const { sessions, deps } = setup(meta({ claudeSessionId: "a", lastMessage: "Ready?" }));
    handleHook("mj-RIC-1", "SessionStart", deps, body);
    expect(sessions.get("mj-RIC-1")?.lastMessage).toBe(expected);
  });

  it("a Resume keeps it even if claude comes back under a new id", () => {
    const { sessions, deps } = setup(meta({ state: "starting", claudeSessionId: "a", lastMessage: "Ready?" }));
    handleHook("mj-RIC-1", "SessionStart", deps, { source: "resume", session_id: "b" });
    expect(sessions.get("mj-RIC-1")?.lastMessage).toBe("Ready?");
  });

  // As claude 2.1.347 sends it: PreToolUse and PermissionRequest together, both with the question,
  // then a Notification six seconds later ("Claude needs your permission").
  const ask = { tool_name: "AskUserQuestion", tool_input: { questions: [{ question: "Which  database?" }] } };

  it.each(["PreToolUse", "PermissionRequest"])("shows the question claude asks, from its %s", (event) => {
    const { sessions, deps } = setup(meta());
    handleHook("mj-RIC-1", event, deps, ask);
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "needs-input", alert: "Which database?" });
  });

  it.each([
    ["PermissionRequest", { tool_name: "Bash", tool_input: { command: "ls" } }],
    ["Notification", { notification_type: "permission_prompt", message: "Claude needs your permission" }],
  ])("a %s after it does not replace the question", (event, body) => {
    const { sessions, deps } = setup(meta());
    handleHook("mj-RIC-1", "PreToolUse", deps, ask);
    handleHook("mj-RIC-1", event, deps, body);
    expect(sessions.get("mj-RIC-1")?.alert).toBe("Which database?");
  });

  it("a question replaces a generic alert, the startup stall's included", () => {
    const { sessions, deps } = setup(meta({ state: "needs-input", alert: "open the terminal and answer" }));
    handleHook("mj-RIC-1", "PermissionRequest", deps, { tool_name: "Bash" });
    expect(sessions.get("mj-RIC-1")?.alert).toBe("claude is asking for a permission");
    handleHook("mj-RIC-1", "PreToolUse", deps, ask);
    expect(sessions.get("mj-RIC-1")?.alert).toBe("Which database?");
  });

  it("falls back to the plain alert, and the answer clears it", () => {
    const { sessions, deps } = setup(meta());
    handleHook("mj-RIC-1", "PreToolUse", deps, { tool_name: "AskUserQuestion", tool_input: { questions: "?" } });
    expect(sessions.get("mj-RIC-1")?.alert).toBe("claude is asking you a question");
    handleHook("mj-RIC-1", "PostToolUse", deps, ask);
    expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "running", alert: null });
  });

  it("swallows a failure instead of throwing", () => {
    const { deps } = setup(meta());
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    deps.sessions.get = () => {
      throw new Error("db closed");
    };
    expect(() => handleHook("mj-RIC-1", "Stop", deps)).not.toThrow();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("records the branch of the worktree claude reports, and says so once", () => {
    const { sessions, events, deps } = setup(meta());
    const branchAt = vi.fn((_checkout: string, cwd: string, last: string | null) => (cwd === "/repo/web/wt" ? "feat/x" : last));
    handleHook("mj-RIC-1", "PostToolUse", { ...deps, branchAt }, { cwd: "/repo/web/wt" });
    expect(branchAt).toHaveBeenCalledWith("/repo/web", "/repo/web/wt", null);
    expect(sessions.get("mj-RIC-1")?.branch).toBe("feat/x");
    expect(events).toHaveLength(1);
    handleHook("mj-RIC-1", "PostToolUse", { ...deps, branchAt }, { cwd: "/repo/web" });
    expect(branchAt).toHaveBeenLastCalledWith("/repo/web", "/repo/web", "feat/x");
    expect(sessions.get("mj-RIC-1")?.branch).toBe("feat/x");
    expect(events).toHaveLength(1);
  });

  it("learns no branch from a subagent's folder or a body with none", () => {
    const { deps } = setup(meta());
    const branchAt = vi.fn(() => "feat/x");
    for (const body of [{ cwd: "/repo/web/wt", agent_id: "a1" }, { cwd: "wt" }, {}, undefined]) {
      handleHook("mj-RIC-1", "PostToolUse", { ...deps, branchAt }, body);
    }
    expect(branchAt).not.toHaveBeenCalled();
  });

  it("forgets the last worktree with its conversation, unless claude is still in it", () => {
    const { sessions, deps } = setup(meta({ branch: "feat/x" }));
    const branchAt = (_checkout: string, _cwd: string, last: string | null) => last;
    handleHook("mj-RIC-1", "SessionStart", { ...deps, branchAt }, { source: "clear", cwd: "/repo/web" });
    expect(sessions.get("mj-RIC-1")?.branch).toBeNull();
  });
});
