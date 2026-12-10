import { describe, expect, it } from "vitest";
import { COLLAPSE_LINES, createCurrentStore, fileDomId, fileId, initialCollapse } from "@/lib/git/changes";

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
