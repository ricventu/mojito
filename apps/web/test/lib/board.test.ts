import { describe, expect, it } from "vitest";
import type { BoardTickets, ProjectRow, SessionMeta, TaskRecord, TicketSummary } from "@mojito/shared";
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
  needsInput,
  railRows,
  sessionForTicket,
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
    );
    expect(section.active.map((t) => t.identifier)).toEqual(["RIC-5", "RIC-13", "RIC-9", "RIC-20", "RIC-12", "RIC-10", "RIC-11"]);
    expect(section.backlog.map((t) => t.identifier)).toEqual(["RIC-3", "RIC-2", "RIC-1"]);
  });

  it("keeps Backlog tickets apart from the active ones", () => {
    const [section] = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "Backlog"), ticket("RIC-2", "Todo"), ticket("RIC-10", "Backlog"), ticket("RIC-3", "Backlog")],
    );
    expect(section.active.map((t) => t.identifier)).toEqual(["RIC-2"]);
    expect(section.backlog.map((t) => t.identifier)).toEqual(["RIC-1", "RIC-3", "RIC-10"]);
  });

  it("makes one section per project, alphabetically, tickets under their own project", () => {
    const sections = groupBoard(
      [project("Zeta"), project("Alpha")],
      [ticket("RIC-1", "Todo", "Zeta"), ticket("RIC-2", "Todo", "Alpha")],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", "Zeta"]);
    expect(sections[0].active.map((t) => t.identifier)).toEqual(["RIC-2"]);
    expect(sections[1].active.map((t) => t.identifier)).toEqual(["RIC-1"]);
  });

  // RIC-592: a new project has no tickets yet.
  it("keeps a mapped project with no ticket", () => {
    const sections = groupBoard([project("Alpha"), project("Beta")], [ticket("RIC-1", "Todo", "Beta")]);
    expect(sections.map((s) => s.project)).toEqual(["Alpha", "Beta"]);
    expect(sections[0]).toEqual({ project: "Alpha", active: [], backlog: [], backlogOpen: false });
  });

  it("keeps a project that only has Backlog tickets", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Backlog")]);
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
    );
    expect(filterBoard(sections, NO_FILTERS, [])).toEqual(sections);
  });

  it("a project filter keeps only those sections", () => {
    const sections = groupBoard(
      [project("Alpha"), project("Beta")],
      [ticket("RIC-1", "Todo", "Alpha"), ticket("RIC-2", "Todo", "Beta")],
    );
    expect(sections.map((s) => s.project)).toEqual(["Alpha", "Beta"]);
    expect(filterBoard(sections, filters({ projects: ["Beta"] }), []).map((s) => s.project)).toEqual(["Beta"]);
  });

  it("keeps an empty project with no filters, and when a project filter selects it", () => {
    const sections = groupBoard([project("Alpha"), project("Beta")], [ticket("RIC-1", "Todo", "Beta")]);
    expect(filterBoard(sections, NO_FILTERS, []).map((s) => s.project)).toEqual(["Alpha", "Beta"]);
    expect(filterBoard(sections, filters({ projects: ["Alpha"] }), []).map((s) => s.project)).toEqual(["Alpha"]);
  });

  it("drops an empty project once a status, search or live filter narrows the board", () => {
    const sections = groupBoard([project("Alpha"), project("Beta")], [ticket("RIC-1", "Todo", "Beta")]);
    const live = [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", project: "Beta" })];
    expect(filterBoard(sections, filters({ statuses: ["Todo"] }), []).map((s) => s.project)).toEqual(["Beta"]);
    expect(filterBoard(sections, filters({ q: "ric-1" }), []).map((s) => s.project)).toEqual(["Beta"]);
    expect(filterBoard(sections, filters({ live: true }), live).map((s) => s.project)).toEqual(["Beta"]);
  });

  it("a selected unknown project matches nothing", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo")]);
    expect(filterBoard(sections, filters({ projects: ["Gone"] }), [])).toEqual([]);
  });

  it("a status filter keeps only those tickets, ORed", () => {
    const sections = groupBoard(
      [project("Alpha")],
      [ticket("RIC-1", "In Review"), ticket("RIC-2", "Todo"), ticket("RIC-3", "In Progress")],
    );
    const [section] = filterBoard(sections, filters({ statuses: ["Todo", "In Review"] }), []);
    expect(ids(section.active)).toEqual(["RIC-1", "RIC-2"]);
  });

  it("the Backlog group shows only with no status or Backlog selected", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Backlog")]);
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
    );
      expect(ids(filterBoard(sections, filters({ labels: ["Bug"] }), [])[0].active)).toEqual(["RIC-1"]);
      expect(ids(filterBoard(sections, filters({ labels: ["Bug", "Feature"] }), [])[0].active)).toEqual(["RIC-1", "RIC-2"]);
    });

    it("opens Backlog and drops a section left empty", () => {
      const sections = groupBoard(
        [project("Alpha"), project("Beta")],
        [labelled("RIC-1", "Backlog", ["Bug"]), ticket("RIC-2", "Todo", "Beta")],
    );
      const out = filterBoard(sections, filters({ labels: ["Bug"] }), []);
      expect(out.map((s) => s.project)).toEqual(["Alpha"]);
      expect(ids(out[0].backlog)).toEqual(["RIC-1"]);
      expect(out[0].backlogOpen).toBe(true);
    });
  });

  describe("priorities", () => {
    const prio = (id: string, status: string, priority?: number) => ({ ...ticket(id, status), ...(priority === undefined ? {} : { priority }) });

    it("keeps tickets with any selected priority; none matches a ticket with no priority sent", () => {
      const sections = groupBoard(
        [project("Alpha")],
        [prio("RIC-1", "Todo", 2), prio("RIC-2", "Todo", 1), prio("RIC-3", "Todo", 0), prio("RIC-4", "Todo")],
    );
      expect(ids(filterBoard(sections, filters({ priorities: ["high"] }), [])[0].active)).toEqual(["RIC-1"]);
      expect(ids(filterBoard(sections, filters({ priorities: ["urgent", "high"] }), [])[0].active)).toEqual(["RIC-2", "RIC-1"]);
      expect(ids(filterBoard(sections, filters({ priorities: ["none"] }), [])[0].active)).toEqual(["RIC-3", "RIC-4"]);
    });

    it("opens Backlog and drops a section left empty", () => {
      const sections = groupBoard(
        [project("Alpha"), project("Beta")],
        [prio("RIC-1", "Backlog", 1), ticket("RIC-2", "Todo", "Beta")],
    );
      const out = filterBoard(sections, filters({ priorities: ["urgent"] }), []);
      expect(out.map((s) => s.project)).toEqual(["Alpha"]);
      expect(ids(out[0].backlog)).toEqual(["RIC-1"]);
      expect(out[0].backlogOpen).toBe(true);
    });
  });

  describe("active sessions", () => {
    const live = filters({ live: true });

    it("keeps only tickets with a live session", () => {
      const sessions = [
        session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" }),
        session("mj-RIC-2", { kind: "ticket", ticket: "RIC-2", state: "ended" }),
      ];
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Todo"), ticket("RIC-3", "Todo")]);
      expect(ids(filterBoard(sections, live, sessions)[0].active)).toEqual(["RIC-1"]);
    });

    it("keeps a ticket whose live session is on a peer (RIC-617)", () => {
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Todo")]);
      const onPeer = [session("mj-RIC-2", { kind: "ticket", ticket: "RIC-2", state: "needs-input" })];
      const out = filterBoard(sections, live, onPeer);
      expect(ids(out[0].active)).toEqual(["RIC-2"]);
    });

    it("opens the Backlog group holding a match", () => {
      const sessions = [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" })];
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Backlog")]);
      const [section] = filterBoard(sections, live, sessions);
      expect(ids(section.backlog)).toEqual(["RIC-1"]);
      expect(section.backlogOpen).toBe(true);
    });

    it("narrows a status filter further", () => {
      const sessions = [
        session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" }),
        session("mj-RIC-2", { kind: "ticket", ticket: "RIC-2", state: "running" }),
      ];
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "In Review"), ticket("RIC-3", "Todo")]);
      const [section] = filterBoard(sections, filters({ live: true, statuses: ["Todo"] }), sessions);
      expect(ids(section.active)).toEqual(["RIC-1"]);
    });

    it("drops a section with no live session", () => {
      const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo")]);
      expect(filterBoard(sections, live, [])).toEqual([]);
    });
  });

  it("a search trims q", () => {
    const sections = groupBoard([project("Alpha")], [ticket("RIC-1", "Todo"), ticket("RIC-2", "Todo")]);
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
    );
    const only = filterBoard(sections, filters({ q: "ric-1" }), []);
    expect(only.map((s) => s.project)).toEqual(["Alpha"]);
    expect(ids(only[0].backlog)).toEqual(["RIC-1"]);
    expect(only[0].backlogOpen).toBe(true);
    const mixed = filterBoard(sections, filters({ q: "ric-2" }), []);
    expect(mixed[0].backlog).toEqual([]);
    expect(mixed[0].backlogOpen).toBe(false);
  });

  it("drops sections left empty", () => {
    const sections = groupBoard(
      [project("Alpha"), project("Beta")],
      [ticket("RIC-1", "Todo", "Alpha"), ticket("RIC-2", "Backlog", "Beta")],
    );
    expect(filterBoard(sections, filters({ statuses: ["Todo"] }), []).map((s) => s.project)).toEqual(["Alpha"]);
  });
});

describe("deskColumns", () => {
  const ids = (cols: ReturnType<typeof deskColumns>) =>
    cols.map((c) => [c.status, c.count, c.groups.map((g) => [g.project, g.tickets.map((t) => t.identifier)])]);
  const board = (tickets: TicketSummary[]) => groupBoard([project("Alpha"), project("Beta")], tickets);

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
    const empty = { project: "Beta", active: [], backlog: [], backlogOpen: false };
    const full = { project: "Alpha", active: [ticket("RIC-1", "Todo")], backlog: [], backlogOpen: false };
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
