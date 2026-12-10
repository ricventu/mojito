import { describe, expect, it } from "vitest";
import type { GraphHighlight } from "@mojito/shared";
import { ApiError } from "@/lib/api";
import {
  changesError,
  changesRange,
  COLLAPSE_LINES,
  createCurrentStore,
  fileDomId,
  fileId,
  initialCollapse,
  noChangesText,
  noRangeText,
} from "@/lib/git/changes";

describe("initialCollapse", () => {
  it("closes a deleted file, with or without counts", () => {
    expect(initialCollapse({ status: "D", path: "x" }, true)).toBe("Deleted");
    expect(initialCollapse({ status: "D", path: "x" }, false)).toBe("Deleted");
    expect(initialCollapse({ status: "D", path: "x", added: 0, removed: 80 }, true)).toBe("Deleted");
  });

  it("closes a diff over the line threshold, naming its size", () => {
    expect(COLLAPSE_LINES).toBe(400);
    expect(initialCollapse({ status: "M", path: "x", added: 300, removed: 101 }, true)).toBe("Large diff · 401 lines");
    expect(initialCollapse({ status: "M", path: "x", added: 300, removed: 100 }, true)).toBeNull();
  });

  it("calls a file without counts binary only when other files have counts", () => {
    expect(initialCollapse({ status: "A", path: "logo.png" }, true)).toBe("Binary");
    // An older peer sends no counts at all: nothing is called binary.
    expect(initialCollapse({ status: "A", path: "logo.png" }, false)).toBeNull();
  });

  it("leaves an ordinary file open", () => {
    expect(initialCollapse({ status: "M", path: "x", added: 4, removed: 12 }, true)).toBeNull();
  });
});

describe("fileId", () => {
  it("tells a rename from a plain file of the same path", () => {
    expect(fileId({ status: "R", path: "b.ts", from: "a.ts" })).not.toBe(fileId({ status: "M", path: "b.ts" }));
  });

  it("is the old path, a NUL, then the path", () => {
    expect(fileId({ status: "R", path: "b.ts", from: "a.ts" })).toBe("a.ts\0b.ts");
    expect(fileId({ status: "M", path: "b.ts" })).toBe("\0b.ts");
  });
});

describe("createCurrentStore", () => {
  it("holds the current file and tells subscribers of a change only", () => {
    const store = createCurrentStore();
    const seen: (string | null)[] = [];
    const off = store.subscribe(() => seen.push(store.get()));
    expect(store.get()).toBeNull();
    store.set("a");
    store.set("a");
    store.set("b");
    off();
    store.set("c");
    expect(seen).toEqual(["a", "b"]);
    expect(store.get()).toBe("c");
  });
});

describe("fileDomId", () => {
  it("is a DOM-safe id that still tells files apart", () => {
    const plain = fileDomId({ status: "M", path: "dir/ü file.ts" });
    const renamed = fileDomId({ status: "R", path: "dir/ü file.ts", from: "old.ts" });
    expect(plain).toMatch(/^[A-Za-z][A-Za-z0-9_-]*$/);
    expect(renamed).toMatch(/^[A-Za-z][A-Za-z0-9_-]*$/);
    expect(plain).not.toBe(renamed);
  });
});

const highlight = (over: Partial<GraphHighlight> = {}): GraphHighlight => ({
  branch: "ric/RIC-12-x",
  tip: "a".repeat(40),
  base: "origin/main",
  baseTip: "b".repeat(40),
  ahead: 2,
  behind: 1,
  merged: false,
  ...over,
});

describe("changesRange", () => {
  it("is the base tip against the branch tip", () => {
    expect(changesRange(highlight())).toEqual({ base: "b".repeat(40), head: "a".repeat(40) });
  });

  it("is null with no highlight, no base, or the tips equal", () => {
    expect(changesRange(null)).toBeNull();
    expect(changesRange(highlight({ base: "", baseTip: "" }))).toBeNull();
    expect(changesRange(highlight({ baseTip: "a".repeat(40) }))).toBeNull();
  });
});

describe("changesError", () => {
  it("reads a peer's catch-all 404 as an older Mojito", () => {
    expect(changesError(new ApiError(404, "not found", null), "mac")).toBe("mac runs an older Mojito");
  });

  it("reads a commit 404 as not found, here or on a peer", () => {
    expect(changesError(new ApiError(404, "commit not found", null), "mac")).toBe("Commit not found");
    expect(changesError(new ApiError(404, "not found", null), null)).toBe("Commit not found");
  });

  it("reads a peer's own project 404 as its words, not an older Mojito", () => {
    expect(changesError(new ApiError(404, "project not found: shop", null), "mac")).toBe("project not found: shop");
    expect(changesError(new ApiError(404, "project not found: shop", null), null)).toBe("project not found: shop");
  });

  it("is the message otherwise", () => {
    expect(changesError(new ApiError(409, "fatal: bad object", null), "mac")).toBe("fatal: bad object");
    expect(changesError(new Error("offline"), null)).toBe("offline");
  });
});

describe("noRangeText", () => {
  it("says there is no branch without a highlight", () => {
    expect(noRangeText(null)).toBe("No branch to compare");
  });

  it("says there is no base for a branch without one", () => {
    expect(noRangeText(highlight({ base: "", baseTip: "" }))).toBe("No base branch to compare against");
  });

  it("says the branch is even when the tips are equal", () => {
    expect(noRangeText(highlight({ baseTip: "a".repeat(40) }))).toBe("No changes: even with origin/main");
  });

  it("is null when there is a range to compare", () => {
    expect(noRangeText(highlight())).toBeNull();
  });
});

describe("noChangesText", () => {
  it("says the branch is even with its base", () => {
    expect(noChangesText("even", "origin/main")).toBe("No changes: even with origin/main");
  });

  it("says a branch on the base's line has nothing of its own", () => {
    expect(noChangesText("no-own-commits", "origin/main")).toBe(
      "No changes of its own: merged with a fast-forward, or nothing committed yet",
    );
  });
});
