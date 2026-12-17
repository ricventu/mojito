import { describe, expect, it } from "vitest";
import { currentList, moveItem, removeItem } from "@/lib/listEdit";

describe("moveItem", () => {
  it("swaps up and down without mutating", () => {
    const list = ["a", "b", "c"];
    expect(moveItem(list, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(list, 1, 1)).toEqual(["a", "c", "b"]);
    expect(list).toEqual(["a", "b", "c"]);
  });

  it("answers the list itself at either end and out of range, so nothing is written", () => {
    const list = ["a", "b", "c"];
    expect(moveItem(list, 0, -1)).toBe(list);
    expect(moveItem(list, 2, 1)).toBe(list);
    expect(moveItem(list, 5, -1)).toBe(list);
  });
});

describe("removeItem", () => {
  it("removes by index without mutating", () => {
    const list = ["a", "b", "c"];
    expect(removeItem(list, 1)).toEqual(["a", "c"]);
    expect(list).toEqual(["a", "b", "c"]);
  });

  it("answers the list itself out of range", () => {
    const list = ["a"];
    expect(removeItem(list, 3)).toBe(list);
    expect(removeItem(list, -1)).toBe(list);
  });
});

describe("currentList", () => {
  it("is the cached list when no write is queued", () => {
    const cached = ["a", "b"];
    expect(currentList(cached, [])).toBe(cached);
  });

  it("is the newest queued write, whatever a refetch put in the cache meanwhile", () => {
    const second = ["b", "a", "c"];
    expect(currentList(["a", "b"], [["b", "a"], second])).toBe(second);
  });

  it("is undefined while settings have never loaded", () => {
    expect(currentList(undefined, [])).toBeUndefined();
  });
});
