import { describe, expect, it } from "vitest";
import { ACCESSORY_SLOTS } from "@/lib/terminal/accessoryKeys";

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
