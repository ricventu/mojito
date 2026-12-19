import { describe, expect, it } from "vitest";
import type { PeerSnapshot, PeersAnswer, SessionMeta } from "@mojito/shared";
import {
  appTitle,
  cardSession,
  freeLaunchHosts,
  freeLaunchProjects,
  launchHosts,
  newlyWaiting,
  offlineRisk,
  othersWaiting,
  peerHref,
  peerSessionForTicket,
  replacePeer,
  waitingEverywhere,
  waitingKey,
  withoutPeerEnded,
  withPeerSession,
} from "@/lib/peers";

const session = (id: string, over: Partial<SessionMeta> = {}): SessionMeta => ({
  id,
  kind: "claude",
  project: null,
  ticket: null,
  cwd: "/repo",
  model: "opus",
  effort: "high",
  state: "running",
  alert: null,
  createdAt: 1,
  lastEventAt: 1,
  title: null,
  endReason: null,
  claudeSessionId: null,
  ...over,
});

const peer = (name: string, projects: string[], over: Partial<PeerSnapshot> = {}): PeerSnapshot => ({
  name,
  url: `https://${name}.t.ts.net`,
  online: true,
  sessions: [],
  projects,
  ticketTitles: {},
  ...over,
});

describe("peerHref", () => {
  it("joins the peer's url, the path and the encoded token", () => {
    expect(peerHref({ url: "https://mac.t.ts.net" }, "/session/mj-RIC-7", "a+b=")).toBe(
      "https://mac.t.ts.net/session/mj-RIC-7?token=a%2Bb%3D",
    );
    expect(peerHref({ url: "https://mac.t.ts.net" }, "/", "t")).toBe("https://mac.t.ts.net/?token=t");
  });
});

describe("launchHosts", () => {
  it("is this instance first, then the online peers that map the ticket's project, in order", () => {
    const hosts = launchHosts({ project: "Web" }, "box", [
      peer("mac", ["Web"]),
      peer("air", ["Web"], { online: false }),
      peer("ios", ["Ios"]),
      peer("mini", ["Web", "Ios"]),
    ]);
    expect(hosts.map((h) => h.name)).toEqual(["box", "mac", "mini"]);
    expect(hosts[0].peer).toBeNull();
    expect(hosts[1].peer?.name).toBe("mac");
  });

  it("a ticket with no project runs here only", () => {
    expect(launchHosts({ project: null }, "box", [peer("mac", ["Web"])]).map((h) => h.name)).toEqual(["box"]);
  });
});

describe("freeLaunchProjects", () => {
  it("is this instance's projects and every online peer's, once each, by name", () => {
    const projects = freeLaunchProjects(["Web", "api"], [
      peer("mac", ["Web", "Ios"]),
      peer("air", ["Old"], { online: false }),
      peer("mini", ["Ios", "Zed"]),
    ]);
    expect(projects).toEqual(["api", "Ios", "Web", "Zed"]);
  });
});

describe("freeLaunchHosts", () => {
  const peers = [peer("mac", ["Web"]), peer("air", ["Web"], { online: false }), peer("mini", ["Ios"])];
  const names = (hosts: ReturnType<typeof freeLaunchHosts>) => hosts.map((h) => [h.name, h.unavailable]);

  it("lists every host, this instance first, each peer in its order, saying why one cannot run it", () => {
    expect(names(freeLaunchHosts("Web", "box", ["Web"], peers))).toEqual([
      ["box", null],
      ["mac", null],
      ["air", "offline"],
      ["mini", "no Web here"],
    ]);
  });

  it("keeps this instance listed, unavailable, when the project is only on a peer", () => {
    const hosts = freeLaunchHosts("Ios", "box", ["Web"], peers);
    expect(names(hosts)).toEqual([
      ["box", "no Ios here"],
      ["mac", "no Ios here"],
      ["air", "offline"],
      ["mini", null],
    ]);
    expect(hosts[3].peer?.name).toBe("mini");
    expect(hosts[0].peer).toBeNull();
  });

  it("General runs anywhere online", () => {
    expect(names(freeLaunchHosts(null, "box", [], peers))).toEqual([
      ["box", null],
      ["mac", null],
      ["air", "offline"],
      ["mini", null],
    ]);
  });

  it("is this instance alone without peers", () => {
    expect(names(freeLaunchHosts("Web", "box", ["Web"], []))).toEqual([["box", null]]);
  });
});

describe("othersWaiting", () => {
  const waiting = [
    { session: session("mj-a", { state: "needs-input" }), host: null },
    { session: session("mj-a", { state: "needs-input" }), host: "mac" },
  ];

  it("leaves out the session on screen, not its namesake on another machine", () => {
    expect(othersWaiting(waiting, { host: null, id: "mj-a" })).toEqual([waiting[1]]);
    expect(othersWaiting(waiting, { host: "mac", id: "mj-a" })).toEqual([waiting[0]]);
    expect(othersWaiting(waiting, { host: null, id: "mj-b" })).toEqual(waiting);
  });
});

describe("peerSessionForTicket", () => {
  const live = session("mj-RIC-7", { kind: "ticket", ticket: "RIC-7" });

  it("finds the ticket's live session on a peer", () => {
    const mac = peer("mac", ["Web"], { sessions: [session("mj-x"), live] });
    expect(peerSessionForTicket([peer("air", []), mac], "RIC-7")).toEqual({ peer: mac, session: live });
  });

  it("is null when no peer runs it", () => {
    expect(peerSessionForTicket([peer("mac", [], { sessions: [session("mj-x")] })], "RIC-7")).toBeNull();
    expect(peerSessionForTicket([], "RIC-7")).toBeNull();
  });
});

describe("cardSession", () => {
  const ticket = (id: string, state: SessionMeta["state"]) => session(id, { kind: "ticket", ticket: "RIC-7", state });
  const local = ticket("mj-RIC-7", "running");
  const ended = ticket("mj-RIC-7", "ended");
  const remote = ticket("mj-RIC-7", "needs-input");
  const mac = peer("mac", ["Web"], { sessions: [remote] });

  it("prefers this instance's live session", () => {
    expect(cardSession(local, [mac], "RIC-7")).toBe(local);
    expect(cardSession(local, [], "RIC-7")).toBe(local);
  });

  it("shows a peer's live session over an ended one here", () => {
    expect(cardSession(ended, [mac], "RIC-7")).toBe(remote);
    expect(cardSession(null, [mac], "RIC-7")).toBe(remote);
  });

  it("falls back to the ended session here, else none", () => {
    expect(cardSession(ended, [peer("mac", [])], "RIC-7")).toBe(ended);
    expect(cardSession(null, [peer("mac", [])], "RIC-7")).toBeNull();
  });
});

describe("replacePeer", () => {
  const answer: PeersAnswer = { self: "box", peers: [peer("mac", []), peer("air", [])] };

  it("replaces the peer by name, keeping the order", () => {
    const next = peer("mac", ["Web"], { online: false });
    expect(replacePeer(answer, next)).toEqual({ self: "box", peers: [next, peer("air", [])] });
  });

  it("returns an unknown peer's answer, and no answer, unchanged", () => {
    expect(replacePeer(answer, peer("nope", []))).toBe(answer);
    expect(replacePeer(undefined, peer("mac", []))).toBeUndefined();
  });

  it("keeps the ended sessions an event leaves out, and takes an empty list", () => {
    const gone = session("mj-a", { state: "ended" });
    const held: PeersAnswer = { self: "box", peers: [peer("mac", [], { ended: [gone] })] };
    expect(replacePeer(held, peer("mac", ["Web"]))?.peers[0]).toMatchObject({ projects: ["Web"], ended: [gone] });
    expect(replacePeer(held, peer("mac", [], { ended: [] }))?.peers[0].ended).toEqual([]);
  });
});

describe("appTitle", () => {
  it("is Mojito until this instance's name is known", () => {
    expect(appTitle(undefined)).toBe("Mojito");
    expect(appTitle("")).toBe("Mojito");
  });

  it("names this instance first", () => {
    expect(appTitle("ai-tonic")).toBe("ai-tonic · Mojito");
  });

  it("leads with the number of sessions waiting, when any", () => {
    expect(appTitle("ai-tonic", 2)).toBe("(2) ai-tonic · Mojito");
    expect(appTitle(undefined, 1)).toBe("(1) Mojito");
    expect(appTitle("ai-tonic", 0)).toBe("ai-tonic · Mojito");
  });
});

describe("waitingEverywhere", () => {
  const waiting = (id: string, at: number) => session(id, { state: "needs-input", lastEventAt: at });

  it("gathers this instance's and online peers' waiting sessions, longest waiting first", () => {
    const here = [waiting("mj-a", 30), session("mj-b")];
    const mac = peer("mac", [], { sessions: [waiting("mj-c", 10), session("mj-d")] });
    const off = peer("air", [], { online: false, sessions: [waiting("mj-e", 1)] });
    expect(waitingEverywhere(here, [mac, off]).map((w) => [w.host, w.session.id])).toEqual([
      ["mac", "mj-c"],
      [null, "mj-a"],
    ]);
  });

  it("is empty when nothing waits", () => {
    expect(waitingEverywhere([session("mj-a")], [])).toEqual([]);
  });
});

describe("newlyWaiting", () => {
  it("keeps only the sessions not waiting before, telling hosts apart", () => {
    const a = { session: session("mj-a", { state: "needs-input" }), host: null };
    const b = { session: session("mj-a", { state: "needs-input" }), host: "mac" };
    expect(newlyWaiting(new Set([waitingKey(a)]), [a, b])).toEqual([b]);
  });
});

describe("offlineRisk", () => {
  it("names the offline peers for an In Progress ticket", () => {
    const peers = [peer("mac", []), peer("air", [], { online: false })];
    expect(offlineRisk({ statusName: "In Progress" }, peers)).toEqual(["air"]);
  });

  it("is empty for another status, or with every peer online", () => {
    expect(offlineRisk({ statusName: "Todo" }, [peer("air", [], { online: false })])).toEqual([]);
    expect(offlineRisk({ statusName: "In Progress" }, [peer("mac", [])])).toEqual([]);
  });
});

describe("withPeerSession", () => {
  const answer: PeersAnswer = { self: "box", peers: [peer("mac", ["Web"]), peer("air", ["Web"])] };

  it("adds the session to that peer's snapshot only", () => {
    const s = session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "starting" });
    expect(withPeerSession(answer, "mac", s)).toEqual({
      self: "box",
      peers: [peer("mac", ["Web"], { sessions: [s] }), peer("air", ["Web"])],
    });
  });

  it("leaves an unknown peer and an unloaded answer alone", () => {
    const s = session("mj-RIC-1");
    expect(withPeerSession(answer, "mini", s)).toBe(answer);
    expect(withPeerSession(undefined, "mac", s)).toBeUndefined();
  });

  it("takes a resumed session out of the ended ones", () => {
    const held: PeersAnswer = { self: "box", peers: [peer("mac", [], { ended: [session("mj-a", { state: "ended" })] })] };
    const live = session("mj-a", { state: "starting" });
    expect(withPeerSession(held, "mac", live)?.peers[0]).toMatchObject({ sessions: [live], ended: [] });
  });
});

describe("withoutPeerEnded", () => {
  it("forgets an ended session on that peer only: ids are unique per node", () => {
    const gone = session("mj-a", { state: "ended" });
    const held: PeersAnswer = { self: "box", peers: [peer("mac", [], { ended: [gone] }), peer("air", [], { ended: [gone] })] };
    expect(withoutPeerEnded(held, "mac", "mj-a")?.peers.map((p) => p.ended)).toEqual([[], [gone]]);
    expect(withoutPeerEnded(undefined, "mac", "mj-a")).toBeUndefined();
  });
});
