import { describe, expect, it } from "vitest";
import type { PeerSnapshot, ProjectRow, SessionMeta, TicketSummary } from "@mojito/shared";
import { looseKey } from "@/lib/board";
import { NO_FILTERS } from "@/lib/filters";
import { columnsAsList, homeBlocks, statusColumns, type HomeBlock, type StatusColumn } from "@/lib/homeBlocks";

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

const ticket = (identifier: string, statusName: string, project: string | null = "Alpha"): TicketSummary => ({
  identifier,
  title: `title ${identifier}`,
  url: `https://linear.app/x/issue/${identifier}`,
  statusName,
  statusType: "unstarted",
  project,
  labels: [],
  assignedToMe: false,
});

const project = (name: string): ProjectRow => ({ name, path: `/repos/${name}`, teamKey: "RIC" });

const blocks = (over: Partial<Parameters<typeof homeBlocks>[0]>): HomeBlock[] =>
  homeBlocks({ projects: [], tickets: [], live: [], ended: [], filters: NO_FILTERS, self: "box", peers: [], ...over });

describe("homeBlocks", () => {
  const names = (list: HomeBlock[]) => list.map((b) => b.project);

  it("is one block per mapped project by name, session-only ones in their place, General last", () => {
    const list = blocks({
      projects: [project("Weflo"), project("Alpha")],
      live: [session("m", { project: "Mojito" }), session("g", { project: null })],
    });
    expect(names(list)).toEqual(["Alpha", "Mojito", "Weflo", null]);
    expect(list.map((b) => b.mapped)).toEqual([true, false, true, false]);
  });

  it("has no General block without a session of its own", () => {
    expect(names(blocks({ projects: [project("Alpha")] }))).toEqual(["Alpha"]);
  });

  it("gives a block its own sessions, live and ended, the ended ones by machine", () => {
    const mac = { ...session("mj-alpha-git", { state: "ended" }), host: "mac" };
    const [alpha] = blocks({
      projects: [project("Alpha")],
      live: [session("a"), session("b", { project: "Weflo" })],
      ended: [session("mj-alpha-git", { state: "ended" }), mac],
      peers: [peer("mac")],
    });
    expect(alpha!.live.map((s) => s.id)).toEqual(["a"]);
    expect(alpha!.ended.map((m) => [m.machine, m.sessions.length])).toEqual([["box", 1], ["mac", 1]]);
  });

  it("keeps the same live id on two machines as two sessions", () => {
    const [alpha] = blocks({
      projects: [project("Alpha")],
      live: [session("mj-alpha-git"), { ...session("mj-alpha-git"), host: "mac" }],
      peers: [peer("mac")],
    });
    expect(alpha!.live.map(looseKey)).toEqual(["/mj-alpha-git", "mac/mj-alpha-git"]);
  });

  it("gives a ticket's session of an unmapped project a block, its ticket no card", () => {
    const [gone] = blocks({
      tickets: [ticket("RIC-1", "Todo", "Gone")],
      live: [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", project: "Gone" })],
    });
    expect(gone).toMatchObject({ project: "Gone", mapped: false, count: 0, columns: [] });
    expect(gone!.live).toHaveLength(1);
  });

  it("has no columns without an active ticket: one line, whatever is in its backlog", () => {
    const [alpha] = blocks({ projects: [project("Alpha")], tickets: [ticket("RIC-1", "Backlog")] });
    expect(alpha).toMatchObject({ columns: [], count: 0, backlogOpen: false });
    expect(alpha!.backlog).toHaveLength(1);
  });

  it("a project pick keeps that block alone, a session-only one too, and nothing for an unknown name", () => {
    const over = { projects: [project("Alpha")], live: [session("g", { project: null }), session("m", { project: "Mojito" })] };
    const picked = (name: string) => names(blocks({ ...over, filters: { ...NO_FILTERS, projects: [name] } }));
    expect(picked("Alpha")).toEqual(["Alpha"]);
    expect(picked("Mojito")).toEqual(["Mojito"]);
    expect(picked("Nowhere")).toEqual([]);
  });

  it("a filter on tickets drops the blocks with no match, and a block that stays keeps its sessions", () => {
    const list = blocks({
      projects: [project("Alpha"), project("Weflo")],
      tickets: [ticket("RIC-1", "Todo", "Alpha"), ticket("RIC-2", "Todo", "Weflo")],
      live: [session("a"), session("g", { project: null })],
      filters: { ...NO_FILTERS, q: "RIC-1" },
    });
    expect(names(list)).toEqual(["Alpha"]);
    expect(list[0]!.live).toHaveLength(1);
  });

  it("still has every block with its sessions when no ticket is known", () => {
    const [alpha] = blocks({ projects: [project("Alpha")], ended: [session("x", { state: "ended" })] });
    expect(alpha!.ended[0]!.sessions).toHaveLength(1);
  });

  it("with the tickets failed a filter on them drops no block, a project pick still does", () => {
    const all = { projects: [project("Alpha"), project("Weflo")], live: [session("g", { project: null })], tickets: null };
    expect(names(blocks({ ...all, filters: { ...NO_FILTERS, q: "x", live: true } }))).toEqual(["Alpha", "Weflo", null]);
    expect(names(blocks({ ...all, filters: { ...NO_FILTERS, q: "x", projects: ["Weflo"] } }))).toEqual(["Weflo"]);
  });
});

describe("statusColumns", () => {
  const ids = (cols: StatusColumn[]) => cols.map((c) => [c.status, c.tickets.map((t) => t.identifier)]);

  it("keeps the three columns, empty ones too, and Other only for a custom status", () => {
    expect(ids(statusColumns([ticket("RIC-1", "Todo")], []))).toEqual([["Todo", ["RIC-1"]], ["In Progress", []], ["In Review", []]]);
    expect(ids(statusColumns([ticket("RIC-4", "QA")], [])).at(-1)).toEqual(["Other", ["RIC-4"]]);
  });

  it("is empty with no active ticket, and keeps only the columns a status filter selects", () => {
    expect(statusColumns([], [])).toEqual([]);
    expect(ids(statusColumns([ticket("RIC-2", "In Review")], ["In Review", "Todo"]))).toEqual([["Todo", []], ["In Review", ["RIC-2"]]]);
  });

  it("reads as a list from what is closest to done, the empty ones left out", () => {
    const cols = statusColumns([ticket("RIC-1", "Todo"), ticket("RIC-4", "QA"), ticket("RIC-2", "In Review")], []);
    expect(ids(columnsAsList(cols))).toEqual([["In Review", ["RIC-2"]], ["Todo", ["RIC-1"]], ["Other", ["RIC-4"]]]);
  });
});
