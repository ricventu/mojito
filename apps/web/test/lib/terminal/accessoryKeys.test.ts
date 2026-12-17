import { describe, expect, it } from "vitest";
import { TOUCH_KEY_IDS, type TouchKeyId } from "@mojito/shared";
import { ACCESSORY_SLOTS, moveKey, slotName, slotsInOrder } from "@/lib/terminal/accessoryKeys";

describe("ACCESSORY_SLOTS", () => {
  it("follows the human's order of use (RIC-644)", () => {
    expect(ACCESSORY_SLOTS.map((s) => (s.kind === "key" ? s.label : s.kind))).toEqual([
      "compose",
      "prompts",
      "→",
      "Tab",
      "Esc",
      "^C",
      "⇧⏎",
      "⏎",
      "↑",
      "↓",
      "←",
      "copy",
      "⇧Tab",
      "attach",
    ]);
  });

  it("sends what xterm would for each key", () => {
    const bytes = Object.fromEntries(ACCESSORY_SLOTS.flatMap((s) => (s.kind === "key" ? [[s.label, s.bytes]] : [])));
    expect(bytes).toEqual({
      "⇧⏎": "\n",
      "⏎": "\r",
      Esc: "\x1b",
      "^C": "\x03",
      "←": "\x1b[D",
      "→": "\x1b[C",
      "↑": "\x1b[A",
      "↓": "\x1b[B",
      Tab: "\t",
      "⇧Tab": "\x1b[Z",
    });
  });
});

describe("the human's order (RIC-659)", () => {
  it("gives every slot its id, in the shipped order", () => {
    expect(ACCESSORY_SLOTS.map((s) => s.id)).toEqual(TOUCH_KEY_IDS);
  });

  it("draws the slots in a stored order", () => {
    const reversed = [...TOUCH_KEY_IDS].reverse();
    expect(slotsInOrder(reversed).map((s) => s.id)).toEqual(reversed);
  });

  it("names every slot", () => {
    expect(ACCESSORY_SLOTS.map(slotName)).toEqual(["Compose", "Quick prompts", "→", "Tab", "Esc", "^C", "⇧⏎", "⏎", "↑", "↓", "←", "Copy text", "⇧Tab", "Attach file"]);
  });

  it("moves a key into another's place", () => {
    const order = ["compose", "prompts", "right", "tab"] as TouchKeyId[];
    expect(moveKey(order, 0, 3)).toEqual(["prompts", "right", "tab", "compose"]);
    expect(moveKey(order, 3, 0)).toEqual(["tab", "compose", "prompts", "right"]);
    expect(moveKey(order, 1, 2)).toEqual(["compose", "right", "prompts", "tab"]);
  });

  it("answers the same order for no move", () => {
    const order = [...TOUCH_KEY_IDS];
    expect(moveKey(order, 2, 2)).toBe(order);
    expect(moveKey(order, -1, 2)).toBe(order);
    expect(moveKey(order, 0, order.length)).toBe(order);
  });
});
