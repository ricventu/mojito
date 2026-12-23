import { describe, expect, it } from "vitest";
import { NO_FILTERS } from "@/lib/filters";
import { foldsUnder, isFolded, keepFolds, readFolds, toggleFold } from "@/lib/homeFolds";

const alone = { ...NO_FILTERS, projects: ["Alpha"] };
const search = (q: string) => ({ ...NO_FILTERS, q });
/** A Storage of one key, enough for this module. */
const store = (value: string | null = null) => {
  let held = value;
  return { getItem: () => held, setItem: (_k: string, v: string) => void (held = v) } as unknown as Storage;
};

describe("folds", () => {
  it("keeps the human's choice per project, General too, across visits", () => {
    const s = store();
    keepFolds(toggleFold(toggleFold(readFolds(s), NO_FILTERS, "Alpha"), NO_FILTERS, null), s);
    const again = readFolds(s);
    expect([isFolded(again, NO_FILTERS, "Alpha"), isFolded(again, NO_FILTERS, null), isFolded(again, NO_FILTERS, "Weflo")]).toEqual([true, true, false]);
    expect(isFolded(toggleFold(again, NO_FILTERS, "Alpha"), NO_FILTERS, "Alpha")).toBe(false);
  });

  it("two projects picked are no reason to open one; one alone, or a filter on tickets, is", () => {
    const f = toggleFold(readFolds(store()), NO_FILTERS, "Alpha");
    expect(isFolded(f, { ...NO_FILTERS, projects: ["Alpha", "Weflo"] }, "Alpha")).toBe(true);
    expect(isFolded(f, alone, "Alpha")).toBe(false);
    for (const by of [search("x"), { ...NO_FILTERS, live: true }, { ...NO_FILTERS, statuses: ["Todo"] }]) {
      expect(isFolded(f, by, "Alpha")).toBe(false);
    }
  });

  it("a fold made while a filter holds it open lasts until the filters change, the kept choice untouched", () => {
    const f = toggleFold(readFolds(store()), search("x"), "Alpha");
    expect(isFolded(f, search("x"), "Alpha")).toBe(true);
    expect(isFolded(f, search("xy"), "Alpha")).toBe(false);
    expect(isFolded(f, NO_FILTERS, "Alpha")).toBe(false);
    expect(isFolded(toggleFold(f, search("x"), "Alpha"), search("x"), "Alpha")).toBe(false);
  });

  it("a fold made under a search is gone once that search is left, also when it comes back", () => {
    const kept = toggleFold(readFolds(store()), NO_FILTERS, "Weflo");
    const f = toggleFold(kept, search("fo"), "Alpha");
    expect(foldsUnder(f, search("fo"))).toBe(f);
    for (const left of [search("foo"), NO_FILTERS]) {
      const back = foldsUnder(foldsUnder(f, left), search("fo"));
      expect(isFolded(back, search("fo"), "Alpha")).toBe(false);
      expect(isFolded(back, NO_FILTERS, "Weflo")).toBe(true);
    }
    // Nothing to drop is no change: the hook sets its state while rendering.
    expect(foldsUnder(kept, search("foo"))).toBe(kept);
  });

  it("folds nothing when the stored value is broken, of another shape, or out of reach", () => {
    for (const value of ["{", '{"a":1}', "[1,2]"]) expect(readFolds(store(value)).kept.size).toBe(0);
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } } as unknown as Storage;
    expect(readFolds(blocked).kept.size).toBe(0);
    expect(readFolds(null).kept.size).toBe(0);
    expect(() => keepFolds(readFolds(null), blocked)).not.toThrow();
  });
});
