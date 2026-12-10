import { describe, expect, it } from "vitest";
import { closeMove } from "@/lib/git/sheetNav";

describe("closeMove", () => {
  it("replaces the tab's first entry with the graph", () => {
    expect(closeMove(0)).toEqual({ kind: "replace" });
  });

  it("steps back once from any entry reached in the app", () => {
    expect(closeMove(1)).toEqual({ kind: "back", steps: 1 });
    expect(closeMove(5)).toEqual({ kind: "back", steps: 1 });
  });
});
