import { describe, expect, it } from "vitest";
import type { PeerSnapshot, SessionMeta, TicketSummary } from "@mojito/shared";
import { byProject } from "@/lib/board";
import { liveEverywhere } from "@/lib/homeSessions";
import { dotSaysState, isCurrent, sessionLabel, sessionName } from "@/lib/sidebar";

function session(id: string, over: Partial<SessionMeta> = {}): SessionMeta {
  return {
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
    ...over,
  };
}

function ticket(identifier: string): TicketSummary {
  return {
    identifier,
    title: `title ${identifier}`,
    url: `https://linear.app/x/issue/${identifier}`,
    statusName: "Todo",
    statusType: "unstarted",
    project: "Alpha",
    labels: [],
    assignedToMe: false,
  };
}

const peer = (name: string, sessions: SessionMeta[]): PeerSnapshot => ({
  name,
  url: `https://${name}.t.ts.net`,
  online: true,
  sessions,
  projects: [],
  ticketTitles: {},
});

describe("the terminal's sidebar", () => {
  it("groups every machine's sessions under one project, General last, newest first", () => {
    const rows = liveEverywhere(
      [session("a", { project: "Beta", createdAt: 1 }), session("b", { project: null, createdAt: 5 })],
      [peer("mac", [session("c", { project: "Beta", createdAt: 2 }), session("d", { project: "Alpha", createdAt: 3 })])],
    );
    expect(byProject(rows).map((g) => [g.project, g.sessions.map((s) => s.id)])).toEqual([
      ["Alpha", ["d"]],
      ["Beta", ["c", "a"]],
      [null, ["b"]],
    ]);
  });
});

describe("sessionLabel", () => {
  const tickets = [ticket("RIC-5")];

  it("a ticket session shows the ticket id and its title", () => {
    expect(sessionLabel(session("mj-RIC-5", { kind: "ticket", ticket: "RIC-5" }), tickets)).toEqual({
      primary: "RIC-5",
      secondary: "title RIC-5",
    });
  });

  it("a ticket no longer in the list has no title", () => {
    expect(sessionLabel(session("mj-RIC-9", { kind: "ticket", ticket: "RIC-9" }), tickets)).toEqual({
      primary: "RIC-9",
      secondary: "",
    });
  });

  it("a session without a ticket has its name alone, never an id", () => {
    expect(sessionLabel(session("mj-mojito-a1b2c3"), tickets)).toEqual({
      primary: "Claude",
      secondary: "",
    });
  });

  it("a shell session is Shell", () => {
    expect(sessionLabel(session("mj-mojito-d4e5f6", { kind: "shell" }), tickets).primary).toBe("Shell");
  });
});

describe("sessionName", () => {
  it("is claude's name for the session once it has one", () => {
    expect(sessionName(session("mj-mojito-a1b2c3", { title: "pippo-test" }))).toBe("pippo-test");
    expect(sessionName(session("mj-mojito-a1b2c3", { kind: "shell", title: "build" }))).toBe("build");
  });

  it("is the kind before that", () => {
    expect(sessionName(session("mj-mojito-a1b2c3"))).toBe("Claude");
    expect(sessionName(session("mj-mojito-a1b2c3", { kind: "shell" }))).toBe("Shell");
  });
});

describe("sessionLabel: a named session", () => {
  it("shows its name", () => {
    expect(sessionLabel(session("mj-mojito-a1b2c3", { title: "pippo-test" }), [])).toEqual({
      primary: "pippo-test",
      secondary: "",
    });
  });

  it("a ticket session keeps its ticket, whatever claude calls it", () => {
    const s = session("mj-RIC-5", { kind: "ticket", ticket: "RIC-5", title: "Fix the login" });
    expect(sessionLabel(s, [ticket("RIC-5")])).toEqual({ primary: "RIC-5", secondary: "title RIC-5" });
  });
});

describe("a peer's session", () => {
  it("takes its title from the peer's ticket titles", () => {
    const s = session("mj-RIC-7", { kind: "ticket", ticket: "RIC-7" });
    expect(sessionLabel(s, [{ identifier: "RIC-7", title: "Ship it" }])).toEqual({ primary: "RIC-7", secondary: "Ship it" });
  });
});

describe("isCurrent", () => {
  it("matches host and id together", () => {
    expect(isCurrent({ host: null, id: "mj-a" }, null, "mj-a")).toBe(true);
    expect(isCurrent({ host: "mac", id: "mj-a" }, "mac", "mj-a")).toBe(true);
  });

  it("is not fooled by the same id on another host", () => {
    expect(isCurrent({ host: "mac", id: "mj-a" }, null, "mj-a")).toBe(false);
    expect(isCurrent({ host: null, id: "mj-a" }, "mac", "mj-a")).toBe(false);
  });

  it("is false with no session on screen or another id", () => {
    expect(isCurrent(undefined, null, "mj-a")).toBe(false);
    expect(isCurrent({ host: null, id: "mj-b" }, null, "mj-a")).toBe(false);
  });
});

describe("dotSaysState", () => {
  it.each([
    ["running", true],
    ["idle", true],
    ["needs-input", false],
    ["starting", false],
  ] as const)("%s: %s", (state, expected) => {
    expect(dotSaysState({ state, kind: "claude" })).toBe(expected);
    expect(dotSaysState({ state, kind: "ticket" })).toBe(expected);
  });

  it("a shell keeps its word", () => {
    expect(dotSaysState({ state: "idle", kind: "shell" })).toBe(false);
  });
});
