import { describe, expect, it } from "vitest";
import type { PeerSnapshot, ProjectRow, SessionMeta, TicketSummary } from "@mojito/shared";
import { looseKey } from "@/lib/board";
import { NO_FILTERS } from "@/lib/filters";
import { workList, type WorkGroup } from "@/lib/workList";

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

const list = (over: Partial<Parameters<typeof workList>[0]>) =>
  workList({ projects: [], tickets: [], live: [], ended: [], filters: NO_FILTERS, self: "box", peers: [], ...over });
const names = (groups: WorkGroup[]) => groups.map((g) => g.project);
const waiting = (g: WorkGroup) => g.waiting.map((w) => [w.status, w.tickets.map((t) => t.identifier)]);
const onTicket = (id: string, over: Partial<SessionMeta> = {}) => session(`mj-${id}`, { kind: "ticket", ticket: id, ...over });

describe("workList", () => {
  it("groups by project name, one only a session knows in its place, General last", () => {
    const { groups, quiet } = list({
      projects: [project("Weflo"), project("Alpha")],
      tickets: [ticket("RIC-1", "Todo", "Weflo"), ticket("RIC-2", "Todo")],
      live: [session("g", { project: null }), session("m", { project: "Mojito" })],
    });
    expect(names(groups)).toEqual(["Alpha", "Mojito", "Weflo", null]);
    expect(groups.map((g) => g.mapped)).toEqual([true, false, true, false]);
    expect(quiet).toEqual([]);
  });

  it("is one row for a ticket and the agent on it, here or on a peer, in the backlog too", () => {
    const { groups } = list({
      projects: [project("Alpha")],
      tickets: [ticket("RIC-1", "In Progress"), ticket("RIC-2", "Todo"), ticket("RIC-3", "In Review"), ticket("RIC-4", "Backlog")],
      live: [onTicket("RIC-1"), { ...onTicket("RIC-3"), host: "mac" }, onTicket("RIC-4")],
      peers: [peer("mac")],
    });
    expect(groups[0]!.live.map(looseKey)).toEqual(["/mj-RIC-1", "mac/mj-RIC-3", "/mj-RIC-4"]);
    expect(waiting(groups[0]!)).toEqual([["Todo", ["RIC-2"]]]);
    expect(groups[0]!.backlog).toEqual([]);
    expect(groups[0]!.count).toBe(4);
  });

  it("lists the tickets by what is closest to done, a custom status last", () => {
    const { groups } = list({
      projects: [project("Alpha")],
      tickets: [ticket("RIC-1", "QA"), ticket("RIC-2", "Todo"), ticket("RIC-3", "In Review"), ticket("RIC-4", "In Progress")],
    });
    expect(waiting(groups[0]!).map(([status]) => status)).toEqual(["In Review", "In Progress", "Todo", "Other"]);
  });

  it("puts a project without a row aside, with its backlog and ended sessions", () => {
    const { groups, quiet } = list({
      projects: [project("Alpha")],
      tickets: [ticket("RIC-1", "Backlog")],
      ended: [session("x", { state: "ended" }), { ...session("x", { state: "ended" }), host: "mac" }],
      peers: [peer("mac")],
    });
    expect(groups).toEqual([]);
    expect(quiet[0]!.backlog).toHaveLength(1);
    expect(quiet[0]!.ended.map((m) => [m.machine, m.sessions.length])).toEqual([["box", 1], ["mac", 1]]);
  });

  it("a project pick keeps that group, without rows too, and lists the other agents apart", () => {
    const over = { projects: [project("Alpha"), project("Weflo")], live: [session("w", { project: "Weflo" }), session("g", { project: null })] };
    const { groups, quiet, elsewhere } = list({ ...over, filters: { ...NO_FILTERS, projects: ["Alpha"] } });
    expect(names(groups)).toEqual(["Alpha"]);
    expect(quiet).toEqual([]);
    expect(elsewhere.map((s) => s.id)).toEqual(["w", "g"]);
  });

  it("a filter on tickets never hides a live session, and drops the groups with neither", () => {
    const { groups, quiet } = list({
      projects: [project("Alpha"), project("Mojito"), project("Weflo")],
      tickets: [ticket("RIC-1", "Todo"), ticket("RIC-2", "Todo", "Weflo"), ticket("RIC-3", "Todo", "Mojito")],
      live: [session("m", { project: "Mojito" })],
      ended: [session("o", { project: "Old", state: "ended" })],
      filters: { ...NO_FILTERS, q: "RIC-1" },
    });
    expect(names(groups)).toEqual(["Alpha", "Mojito"]);
    expect(waiting(groups[1]!)).toEqual([]);
    expect(quiet).toEqual([]);
  });

  it("shows a group whose only match is in its backlog, opened", () => {
    const { groups } = list({ projects: [project("Alpha")], tickets: [ticket("RIC-1", "Backlog")], filters: { ...NO_FILTERS, q: "RIC-1" } });
    expect(groups[0]).toMatchObject({ count: 0, backlogOpen: true });
  });

  it("with the tickets failed a filter on them counts for nothing, a project pick still does", () => {
    const all = { projects: [project("Alpha"), project("Weflo")], live: [session("w", { project: "Weflo" })], tickets: null };
    const asked = list({ ...all, filters: { ...NO_FILTERS, q: "x", live: true } });
    expect([names(asked.groups), names(asked.quiet)]).toEqual([["Weflo"], ["Alpha"]]);
    expect(names(list({ ...all, filters: { ...NO_FILTERS, q: "x", projects: ["Alpha"] } }).groups)).toEqual(["Alpha"]);
  });
});
