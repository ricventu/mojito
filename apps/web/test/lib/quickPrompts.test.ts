import { describe, expect, it } from "vitest";
import { QUICK_PROMPT_MAX } from "@mojito/shared";
import { addQuickPrompt, editQuickPrompt, quickPromptRefusal } from "@/lib/quickPrompts";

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
