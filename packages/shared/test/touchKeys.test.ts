import { describe, expect, it } from "vitest";
import { TouchKeysBody } from "../src/api";
import { completeOrder, newerTouchKeys, readTouchKeys, sameOrder, TOUCH_KEY_IDS, type TouchKeys } from "../src/touchKeys";

const AT = "2026-12-17T10:00:00.000Z";
const at = (editedAt: string, order = [...TOUCH_KEY_IDS]): TouchKeys => ({ order, editedAt });

describe("TOUCH_KEY_IDS", () => {
  it("is the shipped order", () => {
    expect(TOUCH_KEY_IDS).toEqual(["compose", "prompts", "right", "tab", "esc", "ctrl-c", "shift-enter", "enter", "up", "down", "left", "copy", "shift-tab", "attach"]);
  });
});

describe("completeOrder", () => {
  it("keeps a complete order as it is", () => {
    expect(completeOrder(TOUCH_KEY_IDS)).toEqual(TOUCH_KEY_IDS);
    const reversed = [...TOUCH_KEY_IDS].reverse();
    expect(completeOrder(reversed)).toEqual(reversed);
  });

  it("drops unknown and repeated ids, and puts a missing one after its default neighbour", () => {
    const rest = TOUCH_KEY_IDS.filter((id) => id !== "attach" && id !== "compose" && id !== "left");
    const got = completeOrder(["attach", "compose", "nope", "attach", 7, ...rest]);
    expect(got).toEqual(["attach", "compose", ...rest.slice(0, rest.indexOf("down") + 1), "left", ...rest.slice(rest.indexOf("down") + 1)]);
  });

  it("puts a missing first key first", () => {
    expect(completeOrder(TOUCH_KEY_IDS.filter((id) => id !== "compose"))).toEqual(TOUCH_KEY_IDS);
  });

  it("answers the shipped order for nothing", () => {
    expect(completeOrder([])).toEqual(TOUCH_KEY_IDS);
  });
});

describe("readTouchKeys", () => {
  it("reads anything else as none", () => {
    for (const raw of [undefined, null, "x", [], { order: [] }, { editedAt: AT }, { order: "x", editedAt: AT }, { order: [], editedAt: 3 }]) {
      expect(readTouchKeys(raw)).toBeNull();
    }
  });

  it("completes a stored order and keeps its date", () => {
    expect(readTouchKeys({ order: ["attach", "compose"], editedAt: AT })).toEqual({ order: ["attach", ...TOUCH_KEY_IDS.filter((id) => id !== "attach")], editedAt: AT });
  });
});

describe("newerTouchKeys", () => {
  it("takes theirs only when it is strictly newer", () => {
    const later = at("2026-12-17T10:01:00.000Z");
    expect(newerTouchKeys(at(AT), null)).toBeNull();
    expect(newerTouchKeys(null, later)).toBe(later);
    expect(newerTouchKeys(at(AT), later)).toBe(later);
    expect(newerTouchKeys(at(AT), at(AT))).toBeNull();
    expect(newerTouchKeys(later, at(AT))).toBeNull();
  });

  it("never takes a date that does not parse", () => {
    expect(newerTouchKeys(null, at("garbage"))).toBeNull();
    expect(newerTouchKeys(at(AT), at("garbage"))).toBeNull();
  });
});

describe("sameOrder", () => {
  it("compares position by position", () => {
    expect(sameOrder(TOUCH_KEY_IDS, [...TOUCH_KEY_IDS])).toBe(true);
    expect(sameOrder(TOUCH_KEY_IDS, [...TOUCH_KEY_IDS].reverse())).toBe(false);
    expect(sameOrder(TOUCH_KEY_IDS, TOUCH_KEY_IDS.slice(1))).toBe(false);
  });
});

describe("TouchKeysBody", () => {
  it("takes every key once, in any order", () => {
    expect(TouchKeysBody.safeParse({ order: [...TOUCH_KEY_IDS].reverse() }).success).toBe(true);
  });

  it("refuses an order missing a key, repeating one, or with an unknown one", () => {
    expect(TouchKeysBody.safeParse({ order: TOUCH_KEY_IDS.slice(1) }).success).toBe(false);
    expect(TouchKeysBody.safeParse({ order: [...TOUCH_KEY_IDS.slice(1), "right"] }).success).toBe(false);
    expect(TouchKeysBody.safeParse({ order: [...TOUCH_KEY_IDS.slice(1), "nope"] }).success).toBe(false);
  });
});
