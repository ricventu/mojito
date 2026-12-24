import { describe, expect, it } from "vitest";
import type { QuickPrompt } from "@mojito/shared";
import { insertIntoDraft, quickPromptGroups, quickPromptPrefill, rebaseDraft } from "@/lib/quickPrompts";

describe("insertIntoDraft", () => {
  it("starts an empty draft, leaving the caret after a space so pieces chain", () => {
    expect(insertIntoDraft("", 0, 0, "/x")).toEqual({ draft: "/x ", caret: 3 });
  });

  it("is parted from the word before it", () => {
    expect(insertIntoDraft("fix this", 8, 8, "now")).toEqual({ draft: "fix this now ", caret: 13 });
  });

  it("adds no second space where one already is", () => {
    expect(insertIntoDraft("a b", 1, 1, "x")).toEqual({ draft: "a x b", caret: 4 });
    expect(insertIntoDraft("a ", 2, 2, "x")).toEqual({ draft: "a x ", caret: 4 });
  });

  it("takes the place of the selection", () => {
    expect(insertIntoDraft("a OLD b", 2, 5, "x")).toEqual({ draft: "a x b", caret: 4 });
  });

  it("starts a line as it is, and is not glued to a word after it", () => {
    expect(insertIntoDraft("a\n", 2, 2, "x").draft).toBe("a\nx ");
    expect(insertIntoDraft("b", 0, 0, "x")).toEqual({ draft: "x b", caret: 2 });
  });
});

describe("quickPromptGroups", () => {
  const p = (text: string, project: string | null): QuickPrompt => ({ id: text, text, project, excluded: [], editedAt: "2026-12-24T10:00:00.000Z" });

  it("puts the general ones first, then the projects by name, in the list's order", () => {
    const items = [p("w1", "Web"), p("g1", null), p("a1", "api"), p("w2", "Web"), p("g2", null)];
    expect(quickPromptGroups(items, ["Web"])).toEqual([
      { project: null, here: true, prompts: [items[1], items[4]] },
      { project: "api", here: false, prompts: [items[2]] },
      { project: "Web", here: true, prompts: [items[0], items[3]] },
    ]);
  });

  it("has no empty group", () => {
    expect(quickPromptGroups([], ["Web"])).toEqual([]);
    expect(quickPromptGroups([p("w1", "Web")], ["Web"]).map((g) => g.project)).toEqual(["Web"]);
  });
});

describe("quickPromptPrefill", () => {
  const input = { text: "typed", missing: "cut" as const };

  it("takes the composer's draft when it is not blank", () => {
    expect(quickPromptPrefill(" draft\n", input)).toEqual({ text: "draft", missing: null });
  });

  it("else what is in claude's input, with what is missing of it", () => {
    expect(quickPromptPrefill(" \n", input)).toEqual(input);
    expect(quickPromptPrefill(null, input)).toEqual(input);
  });

  it("else nothing", () => {
    expect(quickPromptPrefill(null, null)).toEqual({ text: "", missing: null });
  });
});

describe("rebaseDraft", () => {
  const opened = { text: "old", project: null, excluded: ["Web"] };

  it("keeps a text changed elsewhere when only Skip on was changed here", () => {
    const held = { ...opened, text: "newer" };
    expect(rebaseDraft({ ...opened, excluded: ["Api", "Web"] }, opened, held)).toEqual({ text: "newer", project: null, excluded: ["Api", "Web"] });
  });

  it("takes each field changed here, over the one changed elsewhere", () => {
    const held = { text: "newer", project: "Api", excluded: [] };
    expect(rebaseDraft({ ...opened, text: "mine" }, opened, held)).toEqual({ text: "mine", project: "Api", excluded: [] });
    expect(rebaseDraft({ ...opened, project: "Web" }, opened, held)).toEqual({ text: "newer", project: "Web", excluded: [] });
  });

  it("is the draft as it stands for a prompt no longer listed", () => {
    const draft = { ...opened, text: "mine" };
    expect(rebaseDraft(draft, opened, undefined)).toBe(draft);
  });
});
