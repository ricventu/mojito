import type { GraphHighlight } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { highlightChain, highlightedCommits, highlightSummary, menuCurrent, pickChanges } from "@/lib/git/highlight";

const c = (hash: string, ...parents: string[]) => ({ hash, parents });

describe("highlightChain", () => {
  // main: m2 -> m1 -> root; feature: f2 -> f1 -> m1
  const commits = [c("f2", "f1"), c("m2", "m1"), c("f1", "m1"), c("m1", "root"), c("root")];

  it("is the branch's own commits for an unmerged branch", () => {
    expect([...highlightChain(commits, "f2", "m2")].sort()).toEqual(["f1", "f2"]);
  });

  it("is empty for a branch fast-forwarded into the base", () => {
    expect(highlightChain(commits, "m1", "m2").size).toBe(0);
  });

  it("is empty for a fresh branch at the base tip", () => {
    expect(highlightChain(commits, "m2", "m2").size).toBe(0);
  });

  it("stops at the window's edge", () => {
    expect([...highlightChain([c("f2", "f1")], "f2", "m2")]).toEqual(["f2"]);
  });

  it("is empty when the tip is not loaded", () => {
    expect(highlightChain(commits, "nope", "m2").size).toBe(0);
  });
});

const h = (over: Partial<GraphHighlight> = {}): GraphHighlight => ({
  branch: "ric-505-git",
  tip: "t",
  base: "origin/main",
  baseTip: "b",
  ahead: 3,
  behind: 12,
  merged: false,
  ...over,
});

describe("highlightedCommits", () => {
  // main: m2 -> m1 -> root; side: s1 -> m1
  const commits = [c("m2", "m1"), c("s1", "m1"), c("m1", "root"), c("root")];

  it("is the chain for a highlight with a base", () => {
    expect([...highlightedCommits(commits, h({ tip: "s1", baseTip: "m2" }))]).toEqual(["s1"]);
  });

  it("is empty without a base, so nothing is dimmed", () => {
    expect(highlightedCommits(commits, h({ branch: "main", tip: "m2", base: "", baseTip: "" })).size).toBe(0);
  });

  it("is empty without a highlight", () => {
    expect(highlightedCommits(commits, null).size).toBe(0);
  });
});

describe("highlightSummary", () => {
  const none = { ticket: null, branch: null };
  const ticket = { ticket: "RIC-505", branch: null };
  const picked = (branch: string) => ({ ticket: null, branch });

  it("is null with no highlight and no pick", () => {
    expect(highlightSummary(null, none)).toBeNull();
  });

  it("says there is no branch for a ticket", () => {
    expect(highlightSummary(null, ticket)).toEqual({ branch: null, detail: "No branch for RIC-505" });
  });

  it("says there is no branch by that name", () => {
    expect(highlightSummary(null, picked("gone"))).toEqual({ branch: null, detail: "No branch gone" });
  });

  it("never passes an older peer's checkout off as the pick", () => {
    expect(highlightSummary(h(), picked("other"))).toEqual({ branch: null, detail: "No branch other" });
  });

  it("is the branch alone without a base", () => {
    expect(highlightSummary(h({ base: "", baseTip: "" }), none)).toEqual({ branch: "ric-505-git", detail: "" });
  });

  it("says even with the base when the tip is the base's tip", () => {
    expect(highlightSummary(h({ tip: "b", ahead: 0, merged: true }), none)).toEqual({
      branch: "ric-505-git",
      detail: " · even with origin/main",
    });
  });

  it("says merged for a ticket and for a pick", () => {
    const merged = { branch: "ric-505-git", detail: " · merged into origin/main" };
    expect(highlightSummary(h({ ahead: 0, merged: true }), ticket)).toEqual(merged);
    expect(highlightSummary(h({ ahead: 0, merged: true }), picked("ric-505-git"))).toEqual(merged);
  });

  it("never says merged for the checkout: a branch only behind its upstream", () => {
    expect(highlightSummary(h({ ahead: 0, merged: true }), none)).toEqual({
      branch: "ric-505-git",
      detail: " · 0 ahead · 12 behind origin/main",
    });
  });

  it("never says merged for the base's twin", () => {
    expect(highlightSummary(h({ branch: "main", ahead: 0, behind: 2, merged: true }), picked("main"))).toEqual({
      branch: "main",
      detail: " · 0 ahead · 2 behind origin/main",
    });
  });

  it("counts ahead and behind", () => {
    const counts = { branch: "ric-505-git", detail: " · 3 ahead · 12 behind origin/main" };
    expect(highlightSummary(h(), none)).toEqual(counts);
    expect(highlightSummary(h(), ticket)).toEqual(counts);
  });
});

describe("menuCurrent", () => {
  it("is the pick, else the ticket's branch, else the checkout (null)", () => {
    expect(menuCurrent({ ticket: null, branch: "origin/x" }, h({ branch: "origin/x" }))).toBe("origin/x");
    expect(menuCurrent({ ticket: "RIC-505", branch: null }, h())).toBe("ric-505-git");
    expect(menuCurrent({ ticket: null, branch: null }, h({ branch: "main" }))).toBeNull();
  });

  it("checks nothing for a ticket with no branch: the page is not the checkout's", () => {
    expect(menuCurrent({ ticket: "RIC-505", branch: null }, null)).toBeUndefined();
  });
});

describe("pickChanges", () => {
  it("is false for the item already checked, so a tap on it pushes nothing", () => {
    expect(pickChanges("origin/x", "origin/x")).toBe(false);
    expect(pickChanges(null, null)).toBe(false);
  });

  it("is true for any other item, the checkout from a branchless ticket too", () => {
    expect(pickChanges("origin/x", "main")).toBe(true);
    expect(pickChanges("origin/x", null)).toBe(true);
    expect(pickChanges(undefined, null)).toBe(true);
  });
});
