import { describe, expect, it } from "vitest";
import type { PeerSnapshot, ProjectRow, SessionMeta, TicketSummary } from "@mojito/shared";
import { looseKey } from "@/lib/board";
import { closingTail, endedLoose, liveEverywhere, machineOf, offlineLine, rowMessage, sessionGroups, sinceLabel, ticketTitle } from "@/lib/homeSessions";

const session = (id: string, over: Partial<SessionMeta> = {}): SessionMeta => ({
  id,
  kind: "claude",
  project: "Alpha",
  ticket: null,
  cwd: "/repos/Alpha",
  model: "opus",
  effort: "high",
  state: "idle",
  alert: null,
  createdAt: 1,
  lastEventAt: 1,
  title: null,
  endReason: null,
  claudeSessionId: null,
  lastMessage: null,
  ...over,
});

const peer = (name: string, over: Partial<PeerSnapshot> = {}): PeerSnapshot => ({
  name,
  url: `https://${name}.t.ts.net`,
  online: true,
  sessions: [],
  projects: [],
  ticketTitles: {},
  ...over,
});

const ticket = (identifier: string, project: string | null = "Alpha"): TicketSummary => ({
  identifier,
  title: `title ${identifier}`,
  url: `https://linear.app/x/issue/${identifier}`,
  statusName: "Todo",
  statusType: "unstarted",
  project,
  labels: [],
  assignedToMe: false,
});

const project = (name: string): ProjectRow => ({ name, path: `/repos/${name}`, teamKey: "RIC" });

describe("liveEverywhere", () => {
  it("lists every live session of a project by machine, this one first, newest first in each, whatever its state", () => {
    const here = [
      session("a", { createdAt: 1, state: "needs-input" }),
      session("b", { createdAt: 3, kind: "ticket", ticket: "RIC-1" }),
      session("x", { state: "ended", createdAt: 9 }),
    ];
    const mac = peer("mac", { sessions: [session("c", { createdAt: 2 })] });
    const off = peer("box", { online: false, sessions: [session("d", { createdAt: 8 })] });
    expect(liveEverywhere(here, [mac, off]).map((s) => [s.id, s.host])).toEqual([
      ["b", undefined],
      ["a", undefined],
      ["c", "mac"],
    ]);
  });

  it("keeps a project's sessions together, whichever machine runs them, General last", () => {
    const here = [
      session("f1", { project: "Factorybook", createdAt: 9 }),
      session("g", { project: null, createdAt: 8 }),
      session("m", { project: "Mojito", createdAt: 7 }),
      session("f3", { project: "Factorybook", createdAt: 2 }),
    ];
    const box = peer("ai-tonic", { sessions: [session("f2", { project: "Factorybook", createdAt: 5 })] });
    expect(liveEverywhere(here, [box]).map((s) => s.id)).toEqual(["f1", "f3", "f2", "m", "g"]);
  });

  it("keeps its order when a session changes state", () => {
    const at = (state: SessionMeta["state"]) =>
      liveEverywhere([session("a", { createdAt: 1, state }), session("b", { createdAt: 2 })], []).map((s) => s.id);
    expect(at("needs-input")).toEqual(at("running"));
  });

  it("keeps the same id on two machines as two rows", () => {
    const rows = liveEverywhere([session("mj-mojito-git")], [peer("mac", { sessions: [session("mj-mojito-git")] })]);
    expect(new Set(rows.map(looseKey)).size).toBe(2);
  });
});

describe("closingTail", () => {
  it("keeps whole sentences from the end", () => {
    expect(closingTail(`${"Long start ".repeat(20)}ends. Tests pass. Merge it?`, 30)).toBe("Tests pass. Merge it?");
    expect(closingTail("Short one?")).toBe("Short one?");
  });

  it("cuts a last sentence that is too long at a word, keeping its end", () => {
    const tail = closingTail(`${"word ".repeat(60)}end?`, 20);
    expect(tail).toMatch(/^…(word )+end\?$/);
    expect(tail.length).toBeLessThanOrEqual(21);
  });

  it("never parts a question from what it lists after a colon", () => {
    const question = "Which one should it read: the copy or the replica?";
    expect(closingTail(`All the tests pass now. ${question}`, 60)).toBe(question);
    expect(closingTail(question, 40)).toBe("…it read: the copy or the replica?");
  });

  it("fills up with the words before when the last sentences say too little alone (RIC-672)", () => {
    const text = "Open Claude Code in that folder and write: Run the plan docs/plans/leads.md with subagents. First rebase on origin/main.";
    expect(closingTail(text, 80)).toBe("…Run the plan docs/plans/leads.md with subagents. First rebase on origin/main.");
  });

  it("cuts a single endless word", () => {
    expect(closingTail("x".repeat(50), 10)).toBe(`…${"x".repeat(10)}`);
  });
});

describe("rowMessage", () => {
  it.each([
    ["idle", "normal"],
    ["running", "muted"],
    ["starting", "muted"],
  ] as const)("a %s row shows the last message, %s", (state, tone) => {
    expect(rowMessage(session("a", { state, lastMessage: "Ready?" }))).toEqual({ text: "Ready?", tone });
  });

  it("a blocked row shows its alert instead", () => {
    expect(rowMessage(session("a", { state: "needs-input", alert: "Which database?", lastMessage: "Old." }))).toEqual({
      text: "Which database?",
      tone: "alert",
    });
  });

  it("an older peer's row, or one before its first turn, has none", () => {
    expect(rowMessage(session("a", { lastMessage: undefined }))).toBeNull();
    expect(rowMessage(session("a", { lastMessage: null }))).toBeNull();
  });
});

describe("sinceLabel", () => {
  const now = new Date(2026, 11, 15, 10, 0).getTime();

  it("says since when a session is blocked on the human", () => {
    const at = new Date(2026, 11, 14, 21, 50).getTime();
    expect(sinceLabel(session("a", { state: "needs-input", lastEventAt: at }), now)).toBe("since yesterday 21:50");
    expect(sinceLabel(session("a", { state: "needs-input", lastEventAt: now }), now)).toBe("since 10:00");
  });

  it("is the time alone for an idle one, which shows no word", () => {
    expect(sinceLabel(session("a", { state: "idle", lastEventAt: new Date(2026, 11, 14, 21, 50).getTime() }), now)).toBe("Yesterday 21:50");
    expect(sinceLabel(session("a", { state: "idle", lastEventAt: new Date(2026, 11, 13, 9, 5).getTime() }), now)).toBe("Sun 09:05");
  });

  it("says nothing of one at work, nor of a shell", () => {
    expect(sinceLabel(session("a", { state: "running" }), now)).toBeNull();
    expect(sinceLabel(session("a", { state: "starting" }), now)).toBeNull();
    expect(sinceLabel(session("a", { kind: "shell", state: "idle" }), now)).toBeNull();
  });
});

describe("ticketTitle", () => {
  const s = { ...session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1" }), host: "mac" };

  it("is this board's title, else the peer's, else empty", () => {
    const mac = peer("mac", { ticketTitles: { "RIC-1": "From the Mac" } });
    expect(ticketTitle(s, [ticket("RIC-1")], [mac])).toBe("title RIC-1");
    expect(ticketTitle(s, [], [mac])).toBe("From the Mac");
    expect(ticketTitle(s, [], [])).toBe("");
    expect(ticketTitle(session("a"), [ticket("RIC-1")], [])).toBe("");
  });
});

describe("machineOf", () => {
  const mac = peer("mac");

  it("names this machine as it names a peer's (RIC-689)", () => {
    expect(machineOf({}, "box", [mac])).toBe("box");
    expect(machineOf({ host: "mac" }, "box", [mac])).toBe("mac");
  });

  it("still names this one while the peers are offline", () => {
    expect(machineOf({}, "box", [{ ...mac, online: false }])).toBe("box");
  });

  it("names none while there is only one machine", () => {
    expect(machineOf({}, "box", [])).toBeNull();
  });
});

describe("sessionGroups", () => {
  const onMac = (id: string, over: Partial<SessionMeta> = {}) => ({ ...session(id, over), host: "mac" });

  it("names each machine once over its sessions, under their project", () => {
    const groups = sessionGroups([session("a"), session("b"), onMac("c"), onMac("d", { project: null })], "box", [peer("mac")]);
    expect(groups.map((g) => [g.project, g.machines.map((m) => [m.machine, m.sessions.map((s) => s.id)])])).toEqual([
      ["Alpha", [["box", ["a", "b"]], ["mac", ["c"]]]],
      [null, [["mac", ["d"]]]],
    ]);
  });

  it("names no machine while there is only one", () => {
    const [group] = sessionGroups([session("a"), session("b")], "box", []);
    expect(group!.machines.map((m) => [m.machine, m.sessions.length])).toEqual([[null, 2]]);
  });
});

describe("offlineLine", () => {
  it("names the offline machines", () => {
    expect(offlineLine([peer("mac"), peer("box", { online: false })])).toBe("box is offline, its sessions are not shown.");
    expect(offlineLine([peer("a", { online: false }), peer("b", { online: false })])).toBe(
      "a and b are offline, their sessions are not shown.",
    );
    expect(offlineLine([peer("mac")])).toBeNull();
  });
});

describe("endedLoose", () => {
  it("is newest first, without those whose ticket has a card", () => {
    const sessions = [
      session("live"),
      session("old", { state: "ended", createdAt: 1 }),
      session("new", { state: "ended", createdAt: 5 }),
      session("mj-RIC-1", { state: "ended", createdAt: 9, kind: "ticket", ticket: "RIC-1" }),
      session("mj-RIC-2", { state: "ended", createdAt: 3, kind: "ticket", ticket: "RIC-2" }),
      session("mj-RIC-3", { state: "ended", createdAt: 2, kind: "ticket", ticket: "RIC-3" }),
    ];
    // RIC-2 has left the board; RIC-3's project is not mapped, so it has no card.
    expect(endedLoose(sessions, [], [ticket("RIC-1"), ticket("RIC-3", "Gone")], [project("Alpha")]).map((s) => s.id)).toEqual([
      "new",
      "mj-RIC-2",
      "mj-RIC-3",
      "old",
    ]);
  });

  it("leaves out a peer's session that is live again: never in both lists", () => {
    const mac = peer("mac", { sessions: [session("mj-a")], ended: [session("mj-a", { state: "ended" }), session("mj-b", { state: "ended" })] });
    expect(endedLoose([], [mac], [], []).map(looseKey)).toEqual(["mac/mj-b"]);
  });

  it("adds each online peer's, a ticket with a card here too, after this node's", () => {
    const here = [session("mj-x-git", { state: "ended", createdAt: 1 })];
    const mac = peer("mac", {
      ended: [
        session("mj-x-git", { state: "ended", createdAt: 5 }),
        session("mj-RIC-1", { state: "ended", createdAt: 9, kind: "ticket", ticket: "RIC-1" }),
      ],
    });
    const off = peer("box", { online: false, ended: [session("z", { state: "ended" })] });
    const list = endedLoose(here, [mac, peer("old"), off], [ticket("RIC-1")], [project("Alpha")]);
    expect(list.map(looseKey)).toEqual(["/mj-x-git", "mac/mj-RIC-1", "mac/mj-x-git"]);
  });
});
