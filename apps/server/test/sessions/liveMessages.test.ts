import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MojitoEvent, SessionMeta } from "@mojito/shared";
import { openDb } from "../../src/db/db";
import { SessionsRepo } from "../../src/db/sessions";
import { EventBus } from "../../src/events/bus";
import { handleHook } from "../../src/sessions/hooks";
import { LiveMessages } from "../../src/sessions/liveMessages";
import type { TicketCache } from "../../src/tickets/cache";

const ID = "mj-RIC-1";
const meta = (over: Partial<SessionMeta> = {}): SessionMeta => ({
  id: ID,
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
  claudeSessionId: "abc-1",
  lastMessage: null,
  branch: null,
  ...over,
});

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mojito-live-"));
  mkdirSync(join(dir, "projects", "-repo"), { recursive: true });
  file = join(dir, "projects", "-repo", "abc-1.jsonl");
  writeFileSync(file, "");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** claude says `text` at `at` (ms). */
const say = (text: string, at: number) =>
  appendFileSync(
    file,
    `${JSON.stringify({ type: "assistant", uuid: `u${at}`, timestamp: new Date(at).toISOString(), message: { content: [{ type: "text", text }] } })}\n`,
  );

function setup(row: SessionMeta) {
  const sessions = new SessionsRepo(openDb(":memory:"));
  sessions.insert(row);
  const bus = new EventBus();
  const live = new LiveMessages({ sessions, bus, configDir: dir });
  const events: MojitoEvent[] = [];
  bus.subscribe((e) => events.push(e));
  const tickets = { refresh: () => Promise.resolve() } as unknown as TicketCache;
  const hook = (event: string, at: number, body?: unknown) => handleHook(ID, event, { sessions, bus, tickets, now: () => at }, body);
  return { sessions, events, live, hook, message: () => sessions.get(ID)?.lastMessage };
}

describe("LiveMessages", () => {
  it("shows what claude says as it works, never the turn before (RIC-672)", async () => {
    say("Want me to push the branch?", 1000);
    const { live, hook, message } = setup(meta({ state: "idle", lastMessage: "Want me to push the branch?" }));
    hook("UserPromptSubmit", 2000);
    await live.refresh();
    expect(message()).toBeNull();
    say("I'm running a **review** now.", 3000);
    await live.refresh();
    expect(message()).toBe("I'm running a review now.");
    say("It found one real problem.", 4000);
    await live.refresh();
    expect(message()).toBe("It found one real problem.");
  });

  it("tells the clients once per message, and leaves the time of the last event alone", async () => {
    const { live, events, sessions } = setup(meta({ lastEventAt: 500 }));
    say("Checking.", 3000);
    await live.refresh();
    await live.refresh();
    expect(events).toEqual([{ type: "session.updated", session: sessions.get(ID) }]);
    expect(sessions.get(ID)?.lastEventAt).toBe(500);
  });

  it("keeps a message said before a later event of the same turn", async () => {
    const { live, hook, message } = setup(meta({ state: "idle", lastMessage: "Old." }));
    hook("UserPromptSubmit", 2000);
    say("One question first.", 3000);
    hook("PreToolUse", 4000, { tool_name: "AskUserQuestion", tool_input: { questions: [{ question: "Which?" }] } });
    hook("PostToolUse", 5000);
    await live.refresh();
    expect(message()).toBe("One question first.");
  });

  it("after a restart mid-turn, replaces a message kept from before", async () => {
    say("Newer.", 3000);
    const { live, message } = setup(meta({ lastMessage: "Older." }));
    await live.refresh();
    expect(message()).toBe("Newer.");
  });

  it.each(["idle", "needs-input", "starting", "ended"] as const)("leaves a %s session alone", async (state) => {
    say("Newer.", 3000);
    const { live, message } = setup(meta({ state, lastMessage: "Older." }));
    await live.refresh();
    expect(message()).toBe("Older.");
  });

  it("does not undo a turn that ended, or began, while it was reading", async () => {
    say("Midway.", 3000);
    const ended = setup(meta({ lastMessage: "Older." }));
    const reading = ended.live.refresh();
    ended.hook("Stop", 4000, { last_assistant_message: "Done." });
    await reading;
    expect(ended.message()).toBe("Done.");

    const begun = setup(meta({ lastMessage: "Older." }));
    const again = begun.live.refresh();
    begun.hook("UserPromptSubmit", 5000);
    await again;
    expect(begun.message()).toBeNull();
  });

  it("skips a session with no conversation yet, or whose file is not there", async () => {
    const none = setup(meta({ claudeSessionId: null }));
    await none.live.refresh();
    const missing = setup(meta({ claudeSessionId: "nope" }));
    await missing.live.refresh();
    expect([...none.events, ...missing.events]).toEqual([]);
  });

  it("one session that cannot be read stops neither the others nor the round", async () => {
    const { live, sessions } = setup(meta({ claudeSessionId: "broken" }));
    sessions.insert(meta({ id: "mj-RIC-2", ticket: "RIC-2" }));
    say("Still here.", 3000);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const get = sessions.get.bind(sessions);
    vi.spyOn(sessions, "get").mockImplementation((id) => {
      if (id === ID) throw new Error("boom");
      return get(id);
    });
    writeFileSync(join(dir, "projects", "-repo", "broken.jsonl"), "x\n");
    await live.refresh();
    expect(get("mj-RIC-2")?.lastMessage).toBe("Still here.");
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
