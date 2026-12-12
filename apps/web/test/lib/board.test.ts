import { describe, expect, it } from "vitest";
import type { BoardTickets, PeerSnapshot, ProjectRow, SessionMeta, TaskRecord, TicketSummary } from "@mojito/shared";
import {
  byProject,
  canMarkDone,
  filterBoard,
  groupBoard,
  capActive,
  capsTodo,
  deskColumns,
  refreshBanner,
  splitQuiet,
  linearBanner,
  looseKey,
  needsInput,
  railRows,
  sessionForTicket,
  deskLoose,
  splitLoose,
  startedLabel,
  taskTicket,
} from "@/lib/board";
import { NO_FILTERS, type BoardFilters } from "@/lib/filters";

const project = (name: string): ProjectRow => ({ name, path: `/repos/${name}`, teamKey: "RIC" });

function ticket(identifier: string, statusName: string, projectName: string | null = "Alpha"): TicketSummary {
  return {
    identifier,
    title: `title ${identifier}`,
    url: `https://linear.app/x/issue/${identifier}`,
    statusName,
    statusType: "started",
    project: projectName,
    labels: [],
    assignedToMe: false,
  };
}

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

describe("groupBoard", () => {
  it("orders active tickets In Review, In Progress, Todo, then other states, by numeric id", () => {
    const [section] = groupBoard(
      [project("Alpha")],
      [
        ticket("RIC-10", "Todo"),
        ticket("RIC-9", "Todo"),
        ticket("RIC-3", "Triage"),
        ticket("RIC-4", "In Progress"),
        ticket("RIC-12", "In Review"),
        ticket("RIC-2", "In Review"),
      ],
      [],
    );
    expect(section.active.map((t) => t.identifier)).toEqual(["RIC-2", "RIC-12", "RIC-4", "RIC-9", "RIC-10", "RIC-3"]);
  });

  it("orders by priority within a status, No priority (or none sent) last, then by number", () => {
    const p = (id: string, status: string, priority?: number) => ({ ...ticket(id, status), ...(priority === undefined ? {} : { priority }) });
    const [section] = groupBoard(
      [project("Alpha")],
      [
        p("RIC-10", "Todo", 0),
        p("RIC-11", "Todo"),
        p("RIC-12", "Todo", 4),
        p("RIC-13", "Todo", 1),
        p("RIC-20", "Todo", 2),
        p("RIC-9", "Todo", 2),
        p("RIC-5", "In Progress", 4),
        p("RIC-1", "Backlog", 0),
        p("RIC-2", "Backlog", 3),
        p("RIC-3", "Backlog", 1),
      ],
      [],
    );
    expect(section.active.map((t) => t.identifier)).toEqual(["RIC-5", "RIC-13", "RIC-9", "RIC-20", "RIC-12", "RIC-10", "RIC-11"]);
    expect(section.backlog.map((t) => t.identifier)).toEqual(["RIC-3", "RIC-2", "RIC-1"]);
  });

  it("keeps Backlog tickets apart from the active ones", () => {
    const [section] = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "Backlog"), ticket("RIC-2", "Todo"), ticket("RIC-10", "Backlog"), ticket("RIC-3", "Backlog")],
      [],
    );
    expect(section.active.map((t) => t.identifier)).toEqual(["RIC-2"]);
    expect(section.backlog.map((t) => t.identifier)).toEqual(["RIC-1", "RIC-3", "RIC-10"]);
  });

  it("makes one section per project, alphabetically, tickets under their own project", () => {
    const sections = groupBoard(
      [project("Zeta"), project("Alpha")],
      [ticket("RIC-1", "Todo", "Zeta"), ticket("RIC-2", "Todo", "Alpha")],
      [],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", "Zeta"]);
    expect(sections[0].active.map((t) => t.identifier)).toEqual(["RIC-2"]);
    expect(sections[1].active.map((t) => t.identifier)).toEqual(["RIC-1"]);
  });

  it("keeps a project with no tickets when it has a free session, newest first", () => {
    const [section] = groupBoard(
      [project("Alpha")],
      [],
      [
        session("mj-alpha-aaaaaa", { createdAt: 1 }),
        session("mj-alpha-bbbbbb", { createdAt: 5, kind: "shell" }),
      ],
    );
    expect(section.active).toEqual([]);
    expect(section.loose.map((s) => s.id)).toEqual(["mj-alpha-bbbbbb", "mj-alpha-aaaaaa"]);
  });

  it("hangs a ticket session off its card, not off the loose rows, while the ticket is on the board", () => {
    const [section] = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "Todo")],
      [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", createdAt: 9 })],
    );
    expect(section.loose).toEqual([]);
  });

  // A ticket that left the open list (Done, Canceled, moved, past the first 100) must not take
  // its session off the board with it: a live tmux stays reachable, an ended row removable.
  it("lists a ticket session whose ticket is not on the board as a loose row of its project, any state", () => {
    const [section] = groupBoard(
      [project("Alpha")],
      [ticket("RIC-2", "Todo")],
      [
        session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running", createdAt: 9 }),
        session("mj-RIC-3", { kind: "ticket", ticket: "RIC-3", state: "ended", createdAt: 7 }),
        session("mj-alpha-aaaaaa", { createdAt: 8 }),
      ],
    );
    expect(section.project).toBe("Alpha");
    expect(section.loose.map((s) => s.id)).toEqual(["mj-RIC-1", "mj-alpha-aaaaaa", "mj-RIC-3"]);
  });

  it("puts an orphaned ticket session with no known project in General", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [],
      [
        session("mj-RIC-5", { kind: "ticket", ticket: "RIC-5", project: null }),
        session("mj-RIC-6", { kind: "ticket", ticket: "RIC-6", project: "Gone" }),
      ],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", null]);
    expect(sections[1].loose.map((s) => s.id).sort()).toEqual(["mj-RIC-5", "mj-RIC-6"]);
  });

  // The ticket is listed but its project has no section, so it has no card either.
  it("treats a ticket listed under an unmapped project as not on the board", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [ticket("RIC-7", "Todo", "Gone")],
      [session("mj-RIC-7", { kind: "ticket", ticket: "RIC-7", project: "Gone" })],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", null]);
    expect(sections[1].loose.map((s) => s.id)).toEqual(["mj-RIC-7"]);
  });

  it("puts project-less free sessions in a trailing General section", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "Todo")],
      [session("mj-general-aaaaaa", { project: null })],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", null]);
    expect(sections[1].loose).toHaveLength(1);
  });

  it("gives a free session whose project left the map a place in General", () => {
    const sections = groupBoard([project("Alpha")], [], [session("mj-gone-aaaaaa", { project: "Gone" })]);
    expect(sections.map((s) => s.project)).toEqual(["Alpha", null]);
  });

  it("omits General without loose sessions", () => {
    const sections = groupBoard(
      [project("Alpha"), project("Beta")],
      [ticket("RIC-1", "Todo", "Beta")],
      [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", project: "Beta" })],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", "Beta"]);
  });

  // RIC-592: a new project has no tickets yet, and its header is where its first ticket is made.
  it("keeps a mapped project with no ticket and no session", () => {
    const sections = groupBoard([project("Alpha"), project("Beta")], [ticket("RIC-1", "Todo", "Beta")], []);
    expect(sections.map((s) => s.project)).toEqual(["Alpha", "Beta"]);
    expect(sections[0]).toEqual({ project: "Alpha", active: [], backlog: [], backlogOpen: false, loose: [] });
  });

  it("keeps a project that only has Backlog tickets", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Backlog")], []);
    expect(sections).toHaveLength(1);
  });
});

describe("sessionForTicket", () => {
  it("prefers a live session over a more recent ended one", () => {
    const sessions = [
      session("ended", { ticket: "RIC-1", kind: "ticket", state: "ended", lastEventAt: 20 }),
      session("idle", { ticket: "RIC-1", kind: "ticket", state: "idle", lastEventAt: 10 }),
    ];
    expect(sessionForTicket(sessions, "RIC-1")?.id).toBe("idle");
  });

  it("falls back to the most recent ended one", () => {
    const sessions = [
      session("old", { ticket: "RIC-1", kind: "ticket", state: "ended", lastEventAt: 1 }),
      session("new", { ticket: "RIC-1", kind: "ticket", state: "ended", lastEventAt: 2 }),
    ];
    expect(sessionForTicket(sessions, "RIC-1")?.id).toBe("new");
  });

  it("is null when the ticket has no session", () => {
    expect(sessionForTicket([session("x", { ticket: "RIC-2" })], "RIC-1")).toBeNull();
  });
});

describe("needsInput", () => {
  it("lists needs-input sessions, longest waiting first", () => {
    const sessions = [
      session("a", { state: "needs-input", lastEventAt: 30 }),
      session("b", { state: "running", lastEventAt: 1 }),
      session("c", { state: "needs-input", lastEventAt: 10 }),
    ];
    expect(needsInput(sessions).map((s) => s.id)).toEqual(["c", "a"]);
  });
});

describe("linearBanner", () => {
  const base: BoardTickets = { tickets: [], fetchedAt: null, stale: false, error: null };

  it("is silent when Linear answered", () => {
    expect(linearBanner({ ...base, fetchedAt: 1 })).toBeNull();
  });

  it("names the time of the last good data when the list is stale", () => {
    const at = new Date(2026, 9, 28, 9, 5).getTime();
    expect(linearBanner({ ...base, fetchedAt: at, stale: true, error: "boom" })).toBe(
      "Linear unreachable — data from 09:05",
    );
  });

  it("gives the error when there never was any data", () => {
    expect(linearBanner({ ...base, error: "401 unauthorized" })).toBe("Linear unreachable: 401 unauthorized");
  });
});

describe("filterBoard", () => {
  const filters = (over: Partial<BoardFilters>): BoardFilters => ({ ...NO_FILTERS, ...over });
  const ids = (ts: TicketSummary[]) => ts.map((t) => t.identifier);

  it("changes nothing with no filters", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "Todo"), ticket("RIC-2", "Backlog")],
      [session("mj-free-aaaaaa", { project: null })],
    );
    expect(filterBoard(sections, NO_FILTERS, [])).toEqual(sections);
  });

  it("a project filter keeps only those sections and drops General", () => {
    const sections = groupBoard(
      [project("Alpha"), project("Beta")],
      [ticket("RIC-1", "Todo", "Alpha"), ticket("RIC-2", "Todo", "Beta")],
      [session("mj-free-aaaaaa", { project: null })],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", "Beta", null]);
    expect(filterBoard(sections, filters({ projects: ["Beta"] }), []).map((s) => s.project)).toEqual(["Beta"]);
  });

  it("keeps an empty project with no filters, and when a project filter selects it", () => {
    const sections = groupBoard([project("Alpha"), project("Beta")], [ticket("RIC-1", "Todo", "Beta")], []);
    expect(filterBoard(sections, NO_FILTERS, []).map((s) => s.project)).toEqual(["Alpha", "Beta"]);
    expect(filterBoard(sections, filters({ projects: ["Alpha"] }), []).map((s) => s.project)).toEqual(["Alpha"]);
  });

  it("drops an empty project once a status, search or live filter narrows the board", () => {
    const sections = groupBoard([project("Alpha"), project("Beta")], [ticket("RIC-1", "Todo", "Beta")], []);
    const live = [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", project: "Beta" })];
    expect(filterBoard(sections, filters({ statuses: ["Todo"] }), []).map((s) => s.project)).toEqual(["Beta"]);
    expect(filterBoard(sections, filters({ q: "ric-1" }), []).map((s) => s.project)).toEqual(["Beta"]);
    expect(filterBoard(sections, filters({ live: true }), live).map((s) => s.project)).toEqual(["Beta"]);
  });

  it("a selected unknown project matches nothing", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo")], []);
    expect(filterBoard(sections, filters({ projects: ["Gone"] }), [])).toEqual([]);
  });

  it("a status filter keeps only those tickets, ORed", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "In Review"), ticket("RIC-2", "Todo"), ticket("RIC-3", "In Progress")],
      [],
    );
    const [section] = filterBoard(sections, filters({ statuses: ["Todo", "In Review"] }), []);
    expect(ids(section.active)).toEqual(["RIC-1", "RIC-2"]);
  });

  it("a status filter hides other statuses and loose sessions", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "Todo"), ticket("RIC-2", "QA")],
      [session("mj-free-aaaaaa")],
    );
    const [section] = filterBoard(sections, filters({ statuses: ["Todo"] }), []);
    expect(ids(section.active)).toEqual(["RIC-1"]);
    expect(section.loose).toEqual([]);
  });

  it("the Backlog group shows only with no status or Backlog selected", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Backlog")], []);
    const [todo] = filterBoard(sections, filters({ statuses: ["Todo"] }), []);
    expect(todo.backlog).toEqual([]);
    expect(todo.backlogOpen).toBe(false);
    const [backlog] = filterBoard(sections, filters({ statuses: ["Backlog"] }), []);
    expect(ids(backlog.backlog)).toEqual(["RIC-2"]);
    expect(backlog.backlogOpen).toBe(true);
    expect(backlog.active).toEqual([]);
  });

  it("a search matches identifier, title and labels, case-insensitively", () => {
    const bug = { ...ticket("RIC-4", "Todo"), labels: ["Bug"] };
    const sections = groupBoard(
      [project("Alpha")],
      [ticket("RIC-2", "Todo"), ticket("RIC-3", "Todo"), bug],
      [],
    );
    const active = (q: string) => ids(filterBoard(sections, filters({ q }), [])[0].active);
    expect(active("ric-2")).toEqual(["RIC-2"]);
    expect(active("TITLE ric-3")).toEqual(["RIC-3"]);
    expect(active("bug")).toEqual(["RIC-4"]);
  });

  describe("labels", () => {
    const labelled = (id: string, status: string, labels: string[]) => ({ ...ticket(id, status), labels });

    it("keeps tickets carrying any selected label, by exact name", () => {
      const sections = groupBoard(
        [project("Alpha")],
        [labelled("RIC-1", "Todo", ["Bug"]), labelled("RIC-2", "Todo", ["Feature"]), labelled("RIC-3", "Todo", ["bug"]), ticket("RIC-4", "Todo")],
        [],
      );
      expect(ids(filterBoard(sections, filters({ labels: ["Bug"] }), [])[0].active)).toEqual(["RIC-1"]);
      expect(ids(filterBoard(sections, filters({ labels: ["Bug", "Feature"] }), [])[0].active)).toEqual(["RIC-1", "RIC-2"]);
    });

    it("hides loose sessions, opens Backlog and drops a section left empty", () => {
      const sections = groupBoard(
        [project("Alpha"), project("Beta")],
        [labelled("RIC-1", "Backlog", ["Bug"]), ticket("RIC-2", "Todo", "Beta")],
        [session("mj-free-aaaaaa")],
      );
      const out = filterBoard(sections, filters({ labels: ["Bug"] }), []);
      expect(out.map((s) => s.project)).toEqual(["Alpha"]);
      expect(ids(out[0].backlog)).toEqual(["RIC-1"]);
      expect(out[0].backlogOpen).toBe(true);
      expect(out[0].loose).toEqual([]);
    });
  });

  describe("priorities", () => {
    const prio = (id: string, status: string, priority?: number) => ({ ...ticket(id, status), ...(priority === undefined ? {} : { priority }) });

    it("keeps tickets with any selected priority; none matches a ticket with no priority sent", () => {
      const sections = groupBoard(
        [project("Alpha")],
        [prio("RIC-1", "Todo", 2), prio("RIC-2", "Todo", 1), prio("RIC-3", "Todo", 0), prio("RIC-4", "Todo")],
        [],
      );
      expect(ids(filterBoard(sections, filters({ priorities: ["high"] }), [])[0].active)).toEqual(["RIC-1"]);
      expect(ids(filterBoard(sections, filters({ priorities: ["urgent", "high"] }), [])[0].active)).toEqual(["RIC-2", "RIC-1"]);
      expect(ids(filterBoard(sections, filters({ priorities: ["none"] }), [])[0].active)).toEqual(["RIC-3", "RIC-4"]);
    });

    it("hides loose sessions, opens Backlog and drops a section left empty", () => {
      const sections = groupBoard(
        [project("Alpha"), project("Beta")],
        [prio("RIC-1", "Backlog", 1), ticket("RIC-2", "Todo", "Beta")],
        [session("mj-free-aaaaaa")],
      );
      const out = filterBoard(sections, filters({ priorities: ["urgent"] }), []);
      expect(out.map((s) => s.project)).toEqual(["Alpha"]);
      expect(ids(out[0].backlog)).toEqual(["RIC-1"]);
      expect(out[0].backlogOpen).toBe(true);
      expect(out[0].loose).toEqual([]);
    });
  });

  describe("active sessions", () => {
    const live = filters({ live: true });

    it("keeps only tickets with a live session", () => {
      const sessions = [
        session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" }),
        session("mj-RIC-2", { kind: "ticket", ticket: "RIC-2", state: "ended" }),
      ];
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Todo"), ticket("RIC-3", "Todo")], sessions);
      expect(ids(filterBoard(sections, live, sessions)[0].active)).toEqual(["RIC-1"]);
    });

    it("keeps a ticket whose live session is on a peer (RIC-617)", () => {
      // The board is grouped from this instance's sessions; `live` is also handed the peers'.
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Todo")], []);
      const onPeer = [session("mj-RIC-2", { kind: "ticket", ticket: "RIC-2", state: "needs-input" })];
      const out = filterBoard(sections, live, onPeer);
      expect(ids(out[0].active)).toEqual(["RIC-2"]);
      expect(out[0].loose).toEqual([]);
    });

    it("keeps live loose sessions and drops ended ones", () => {
      const sessions = [session("mj-free-aaaaaa", { state: "idle" }), session("mj-free-bbbbbb", { state: "ended" })];
      const sections = groupBoard([project("Alpha")], [], sessions);
      expect(filterBoard(sections, live, sessions)[0].loose.map((s) => s.id)).toEqual(["mj-free-aaaaaa"]);
    });

    it("opens the Backlog group holding a match", () => {
      const sessions = [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" })];
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Backlog")], sessions);
      const [section] = filterBoard(sections, live, sessions);
      expect(ids(section.backlog)).toEqual(["RIC-1"]);
      expect(section.backlogOpen).toBe(true);
    });

    it("narrows a status filter further", () => {
      const sessions = [
        session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" }),
        session("mj-RIC-2", { kind: "ticket", ticket: "RIC-2", state: "running" }),
      ];
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "In Review"), ticket("RIC-3", "Todo")], sessions);
      const [section] = filterBoard(sections, filters({ live: true, statuses: ["Todo"] }), sessions);
      expect(ids(section.active)).toEqual(["RIC-1"]);
    });

    it("drops a section with no live session", () => {
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo")], []);
      expect(filterBoard(sections, live, [])).toEqual([]);
    });
  });

  it("a search trims q", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Todo")], []);
    expect(ids(filterBoard(sections, filters({ q: "  ric-2 " }), [])[0].active)).toEqual(["RIC-2"]);
  });

  it("a search opens a Backlog group with a match", () => {
    const sections = groupBoard(
      [project("Alpha"), project("Beta")],
      [
        ticket("RIC-1", "Backlog", "Alpha"),
        ticket("RIC-2", "Todo", "Alpha"),
        ticket("RIC-3", "Backlog", "Beta"),
        ticket("RIC-4", "Todo", "Beta"),
      ],
      [],
    );
    const only = filterBoard(sections, filters({ q: "ric-1" }), []);
    expect(only.map((s) => s.project)).toEqual(["Alpha"]);
    expect(ids(only[0].backlog)).toEqual(["RIC-1"]);
    expect(only[0].backlogOpen).toBe(true);
    const mixed = filterBoard(sections, filters({ q: "ric-2" }), []);
    expect(mixed[0].backlog).toEqual([]);
    expect(mixed[0].backlogOpen).toBe(false);
  });

  it("a search matches loose sessions by ticket, id or kind", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [],
      [session("mj-sh-aaaaaa", { kind: "shell" }), session("mj-cl-bbbbbb", { kind: "claude" })],
    );
    const [section] = filterBoard(sections, filters({ q: "shell" }), []);
    expect(section.loose.map((s) => s.id)).toEqual(["mj-sh-aaaaaa"]);
    expect(filterBoard(sections, filters({ q: "bbbbbb" }), [])[0].loose.map((s) => s.id)).toEqual(["mj-cl-bbbbbb"]);
  });

  it("drops sections left empty", () => {
    const sections = groupBoard(
      [project("Alpha"), project("Beta")],
      [ticket("RIC-1", "Todo", "Alpha"), ticket("RIC-2", "Backlog", "Beta")],
      [],
    );
    expect(filterBoard(sections, filters({ statuses: ["Todo"] }), []).map((s) => s.project)).toEqual(["Alpha"]);
  });
});

describe("deskColumns", () => {
  const ids = (cols: ReturnType<typeof deskColumns>) =>
    cols.map((c) => [c.status, c.count, c.groups.map((g) => [g.project, g.tickets.map((t) => t.identifier)])]);
  const board = (tickets: TicketSummary[]) => groupBoard([project("Alpha"), project("Beta")], tickets, []);

  it("lays every project's active tickets out Todo, In Progress, In Review, grouped by project in board order", () => {
    const sections = board([
      ticket("RIC-9", "In Review", "Beta"),
      ticket("RIC-2", "In Progress", "Alpha"),
      ticket("RIC-3", "Todo", "Beta"),
      ticket("RIC-10", "Todo", "Alpha"),
      ticket("RIC-1", "Todo", "Alpha"),
    ]);
    expect(ids(deskColumns(sections, []))).toEqual([
      ["Todo", 3, [["Alpha", ["RIC-1", "RIC-10"]], ["Beta", ["RIC-3"]]]],
      ["In Progress", 1, [["Alpha", ["RIC-2"]]]],
      ["In Review", 1, [["Beta", ["RIC-9"]]]],
    ]);
  });

  it("keeps an empty column with no groups, and leaves Backlog out", () => {
    expect(ids(deskColumns(board([ticket("RIC-1", "Todo"), ticket("RIC-2", "Backlog")]), []))).toEqual([
      ["Todo", 1, [["Alpha", ["RIC-1"]]]],
      ["In Progress", 0, []],
      ["In Review", 0, []],
    ]);
  });

  it("puts any other status in an Other column, only when there is one", () => {
    const cols = deskColumns(board([ticket("RIC-1", "Todo"), ticket("RIC-4", "QA", "Beta")]), []);
    expect(ids(cols).map(([status]) => status)).toEqual(["Todo", "In Progress", "In Review", "Other"]);
    expect(ids(cols)[3]).toEqual(["Other", 1, [["Beta", ["RIC-4"]]]]);
  });

  it("shows only the columns a status filter selects", () => {
    expect(ids(deskColumns(board([ticket("RIC-2", "In Review")]), ["In Review", "Todo"]))).toEqual([
      ["Todo", 0, []],
      ["In Review", 1, [["Alpha", ["RIC-2"]]]],
    ]);
    expect(deskColumns(board([]), ["Backlog"])).toEqual([]);
  });
});

describe("railRows", () => {
  it("counts each project's In Review, In Progress and Todo tickets, in board order", () => {
    const rows = railRows(
      [project("beta"), project("Alpha")],
      [
        ticket("RIC-1", "Todo", "Alpha"),
        ticket("RIC-2", "Todo", "Alpha"),
        ticket("RIC-3", "In Review", "Alpha"),
        ticket("RIC-4", "In Progress", "beta"),
        ticket("RIC-5", "Backlog", "beta"),
        ticket("RIC-6", "Todo", "Gone"),
      ],
      [],
    );
    expect(rows).toEqual([
      { project: "Alpha", todo: 2, progress: 0, review: 1, waiting: false },
      { project: "beta", todo: 0, progress: 1, review: 0, waiting: false },
    ]);
  });

  it("marks a project one of whose sessions waits on the human", () => {
    const rows = railRows(
      [project("Alpha"), project("Beta")],
      [],
      [session("a", { project: "Beta", state: "needs-input" }), session("b", { project: "Alpha", state: "running" })],
    );
    expect(rows.map((r) => [r.project, r.waiting])).toEqual([
      ["Alpha", false],
      ["Beta", true],
    ]);
  });
});

function peer(name: string, sessions: SessionMeta[], online = true): PeerSnapshot {
  return { name, url: `http://${name}`, online, sessions, projects: [], ticketTitles: {} };
}

describe("groupBoard with peers", () => {
  it("merges an online peer's sessions into the loose rows, newest first across hosts, tagged with the host", () => {
    const [section] = groupBoard([project("Alpha")], [], [session("mj-alpha-aaaaaa", { createdAt: 1 })], [
      peer("mac", [session("mj-alpha-bbbbbb", { createdAt: 5 })]),
    ]);
    expect(section.loose.map((s) => [s.host ?? null, s.id])).toEqual([
      ["mac", "mj-alpha-bbbbbb"],
      [null, "mj-alpha-aaaaaa"],
    ]);
  });

  it("keeps both rows when two hosts share an id, with distinct keys", () => {
    const [section] = groupBoard([project("Alpha")], [], [session("mj-alpha-git")], [peer("mac", [session("mj-alpha-git")])]);
    expect(section.loose.map(looseKey).sort()).toEqual(["/mj-alpha-git", "mac/mj-alpha-git"]);
  });

  it("leaves a peer's ticket session on its card while the ticket is on the board", () => {
    const s = session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" });
    expect(groupBoard([project("Alpha")], [ticket("RIC-1", "Todo")], [], [peer("mac", [s])])[0].loose).toEqual([]);
  });

  it("puts a peer session of a project not mapped here in General", () => {
    const sections = groupBoard([project("Alpha")], [], [], [peer("mac", [session("mj-gamma-aaaaaa", { project: "Gamma" })])]);
    expect(sections.map((s) => [s.project, s.loose.map((l) => l.id)])).toEqual([
      ["Alpha", []],
      [null, ["mj-gamma-aaaaaa"]],
    ]);
  });

  it("ignores an offline peer's sessions", () => {
    expect(groupBoard([project("Alpha")], [], [], [peer("mac", [session("mj-alpha-aaaaaa")], false)])[0].loose).toEqual([]);
  });

  it("never lists a peer's ended session: its Remove and Resume would act on this instance's same id", () => {
    const ended = session("mj-alpha-git", { state: "ended" });
    expect(groupBoard([project("Alpha")], [], [], [peer("mac", [ended])])[0].loose).toEqual([]);
  });

  it("keeps a peer row's host through deskLoose", () => {
    const sections = groupBoard([project("Alpha")], [], [], [peer("mac", [session("mj-alpha-aaaaaa")])]);
    expect(deskLoose(sections).live.map((s) => s.host)).toEqual(["mac"]);
  });
});

describe("deskLoose", () => {
  it("splits the board's loose sessions: live by project then newest, ended newest first", () => {
    const sessions = [
      session("idle", { state: "idle", createdAt: 2 }),
      session("run-beta", { state: "running", createdAt: 9, project: "Beta" }),
      session("wait", { state: "needs-input", createdAt: 5 }),
      session("free", { state: "idle", createdAt: 1, project: null }),
      session("gone-old", { state: "ended", createdAt: 1 }),
      session("gone-new", { state: "ended", createdAt: 7 }),
      session("gone-tkt", { kind: "ticket", ticket: "RIC-1", state: "ended", createdAt: 8 }),
      session("gone-beta", { state: "ended", createdAt: 3, project: "Beta" }),
    ];
    const projects = [project("Alpha"), project("Beta")];
    const loose = (f: Partial<BoardFilters> = {}) => {
      const filters = { ...NO_FILTERS, ...f };
      const { live, ended } = deskLoose(filterBoard(groupBoard(projects, [ticket("RIC-1", "Todo")], sessions), filters, sessions));
      return { live: live.map((s) => s.id), ended: ended.map((s) => s.id) };
    };
    // A state never moves a row: "wait" stays under "idle"'s project, by creation.
    expect(loose()).toEqual({ live: ["wait", "idle", "run-beta", "free"], ended: ["gone-new", "gone-beta", "gone-old"] });
    expect(loose({ projects: ["Beta"] })).toEqual({ live: ["run-beta"], ended: ["gone-beta"] });
    expect(loose({ statuses: ["Todo"] })).toEqual({ live: [], ended: [] });
  });
});

describe("byProject", () => {
  it("groups sessions by project in board order, General last, each keeping its order", () => {
    const groups = byProject([
      session("a", { project: "beta" }),
      session("b", { project: null }),
      session("c", { project: "Alpha" }),
      session("d", { project: "beta" }),
    ]);
    expect(groups.map((g) => [g.project, g.sessions.map((s) => s.id)])).toEqual([
      ["Alpha", ["c"]],
      ["beta", ["a", "d"]],
      [null, ["b"]],
    ]);
  });

  it("is empty for no sessions", () => {
    expect(byProject([])).toEqual([]);
  });
});

describe("capsTodo", () => {
  it("caps Todo groups on a plain board only: a narrowing filter must not hide a match", () => {
    expect(capsTodo(NO_FILTERS)).toBe(true);
    expect(capsTodo({ ...NO_FILTERS, projects: ["Alpha"] })).toBe(true);
    expect(capsTodo({ ...NO_FILTERS, statuses: ["Todo"] })).toBe(true);
    expect(capsTodo({ ...NO_FILTERS, q: "x" })).toBe(false);
    expect(capsTodo({ ...NO_FILTERS, live: true })).toBe(false);
    expect(capsTodo({ ...NO_FILTERS, labels: ["bug"] })).toBe(false);
    expect(capsTodo({ ...NO_FILTERS, priorities: ["high"] })).toBe(false);
  });
});

describe("splitLoose", () => {
  it("puts live sessions above ended ones, each keeping its order", () => {
    const loose = [
      session("a", { state: "ended" }),
      session("b", { state: "idle" }),
      session("c", { state: "ended" }),
      session("d", { state: "needs-input" }),
    ];
    const { live, ended } = splitLoose(loose);
    expect(live.map((s) => s.id)).toEqual(["b", "d"]);
    expect(ended.map((s) => s.id)).toEqual(["a", "c"]);
  });
});

describe("startedLabel", () => {
  const now = new Date(2026, 10, 4, 15, 0).getTime(); // Wed 4 Nov 2026
  const at = (day: number, h: number, m: number) => new Date(2026, 10, day, h, m).getTime();

  it("is the time alone today", () => {
    expect(startedLabel(at(4, 9, 5), now)).toBe("09:05");
  });
  it("says Yesterday for the day before, even a few minutes before midnight", () => {
    expect(startedLabel(at(3, 23, 58), now)).toBe("Yesterday 23:58");
  });
  it("names the weekday within the last week", () => {
    expect(startedLabel(at(1, 21, 32), now)).toBe("Sun 21:32");
  });
  it("gives the date beyond a week", () => {
    expect(startedLabel(new Date(2026, 9, 20, 8, 0).getTime(), now)).toBe("20 Oct 08:00");
  });
});

describe("canMarkDone", () => {
  it("is offered only for a ticket in review", () => {
    expect(canMarkDone("In Review")).toBe(true);
    for (const status of ["Backlog", "Todo", "In Progress", "Done", "Canceled", ""]) {
      expect(canMarkDone(status)).toBe(false);
    }
  });
});

describe("taskTicket", () => {
  const task = (result: TaskRecord["result"]): Pick<TaskRecord, "result"> => ({ result });
  const created = { identifier: "RIC-2", url: "https://linear.app/x/issue/RIC-2" };

  it("finds the ticket the task created", () => {
    const target = ticket("RIC-2", "Todo");
    expect(taskTicket(task(created), [ticket("RIC-1", "Todo"), target])).toBe(target);
  });

  it("answers null while the task has created nothing", () => {
    expect(taskTicket(task(null), [ticket("RIC-2", "Todo")])).toBeNull();
  });

  it("answers null for a ticket not on the board: not polled yet, or closed since", () => {
    expect(taskTicket(task(created), [ticket("RIC-1", "Todo")])).toBeNull();
  });
});

describe("search over loose sessions", () => {
  const sections = (loose: SessionMeta[]) => [{ project: "Alpha", active: [], backlog: [], backlogOpen: false, loose }];
  const q = (text: string): BoardFilters => ({ ...NO_FILTERS, q: text });

  it("matches what the row shows: its name and its project", () => {
    const named = session("mj-alpha-1a2b3c", { title: "Fix login" });
    expect(filterBoard(sections([named]), q("login"), [])[0].loose).toEqual([named]);
    expect(filterBoard(sections([named]), q("alph"), [])[0].loose).toEqual([named]);
    expect(filterBoard(sections([named]), q("nothing"), [])).toEqual([]);
  });

  it("matches a peer's row by its host name", () => {
    const remote = { ...session("mj-alpha-aaaaaa"), host: "mac" };
    expect(filterBoard(sections([remote, session("mj-alpha-bbbbbb")]), q("mac"), [])[0].loose).toEqual([remote]);
  });
});

describe("capActive", () => {
  const active = [
    ticket("RIC-1", "In Review"),
    ticket("RIC-2", "In Progress"),
    ...[3, 4, 5, 6, 7, 8, 9].map((n) => ticket(`RIC-${n}`, "Todo")),
  ];

  it("keeps every card before Todo and the first cap Todo ones", () => {
    const { shown, more } = capActive(active, 5);
    expect(shown.map((t) => t.identifier)).toEqual(["RIC-1", "RIC-2", "RIC-3", "RIC-4", "RIC-5", "RIC-6", "RIC-7"]);
    expect(more).toBe(2);
  });

  it("leaves a short Todo alone", () => {
    expect(capActive(active.slice(0, 4), 5)).toEqual({ shown: active.slice(0, 4), more: 0 });
  });
});

describe("splitQuiet", () => {
  it("folds the empty projects apart, keeping board order", () => {
    const empty = { project: "Beta", active: [], backlog: [], backlogOpen: false, loose: [] };
    const full = { project: "Alpha", active: [ticket("RIC-1", "Todo")], backlog: [], backlogOpen: false, loose: [] };
    const gamma = { ...empty, project: "Gamma" };
    expect(splitQuiet([full, empty, gamma])).toEqual({ busy: [full], quiet: [empty, gamma] });
  });
});

describe("refreshBanner", () => {
  it("says what failed and since when the board is unchanged", () => {
    const at = new Date(2026, 11, 3, 9, 5).getTime();
    expect(refreshBanner("Network error", at)).toBe("Refresh failed: Network error. Showing data from 09:05.");
    expect(refreshBanner("Network error", 0)).toBe("Refresh failed: Network error.");
  });
});
