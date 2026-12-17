import { describe, expect, it } from "vitest";
import { QUICK_PROMPT_MAX } from "@mojito/shared";
import { addQuickPrompt, editQuickPrompt, insertIntoDraft, moveQuickPrompt, quickPromptRefusal, rowDraft } from "@/lib/quickPrompts";

describe("quickPromptRefusal", () => {
  it("refuses a blank text, one over the limit and a repeat, all once trimmed", () => {
    expect(quickPromptRefusal([], " \n")).toBe("Text required");
    expect(quickPromptRefusal([], "x".repeat(QUICK_PROMPT_MAX + 1))).toBe("At most 4000 characters");
    expect(quickPromptRefusal(["a"], " a ")).toBe("This quick prompt already exists");
  });

  it("accepts a text at the limit, spaces around it not counted", () => {
    expect(quickPromptRefusal([], ` ${"x".repeat(QUICK_PROMPT_MAX)} `)).toBeNull();
  });

  it("does not hold an entry against itself", () => {
    expect(quickPromptRefusal(["a", "b"], "a ", 0)).toBeNull();
    expect(quickPromptRefusal(["a", "b"], "a", 1)).not.toBeNull();
  });
});

describe("addQuickPrompt", () => {
  it("adds at the end, trimmed", () => {
    expect(addQuickPrompt(["a"], " /impeccable audit\n")).toEqual(["a", "/impeccable audit"]);
  });

  it("answers the list itself for a refused text", () => {
    const list = ["a"];
    expect(addQuickPrompt(list, "a")).toBe(list);
  });
});

describe("editQuickPrompt", () => {
  it("replaces in place, trimmed", () => {
    expect(editQuickPrompt(["a", "b"], 0, " c ")).toEqual(["c", "b"]);
  });

  it("answers the list itself for a refused or unchanged text, or an index out of range", () => {
    const list = ["a", "b"];
    expect(editQuickPrompt(list, 0, "b")).toBe(list);
    expect(editQuickPrompt(list, 0, "a ")).toBe(list);
    expect(editQuickPrompt(list, 2, "c")).toBe(list);
  });
});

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

describe("moveQuickPrompt", () => {
  it("moves the row as it is typed, for a tap that did not blur the field", () => {
    expect(moveQuickPrompt(["a", "b"], 1, -1, " b2 ")).toEqual(["b2", "a"]);
  });

  it("moves an untouched row, and answers the list itself when nothing changes", () => {
    const list = ["a", "b"];
    expect(moveQuickPrompt(list, 0, 1, "a")).toEqual(["b", "a"]);
    expect(moveQuickPrompt(list, 0, -1, "a")).toBe(list);
  });
});

describe("rowDraft", () => {
  it("is the stored text", () => {
    expect(rowDraft("a", null)).toBe("a");
  });

  it("is what was typed when its save failed and the old text is back", () => {
    expect(rowDraft("a", { base: "a", typed: "a long rewrite" })).toBe("a long rewrite");
  });

  it("is never another prompt's failed edit, once the row holds another text", () => {
    expect(rowDraft("b", { base: "a", typed: "a long rewrite" })).toBe("b");
  });
});
