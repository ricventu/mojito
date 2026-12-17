import { describe, expect, it, vi } from "vitest";
import { QUICK_PROMPT_MAX, QUICK_PROMPTS_MAX, QuickPromptsBody, readQuickPrompts } from "../src";

describe("readQuickPrompts", () => {
  it("keeps the valid entries, trimmed, and drops the others alone, with one warning", () => {
    const warn = vi.fn();
    expect(readQuickPrompts([" a ", 1, "", "a", "x".repeat(QUICK_PROMPT_MAX + 1), "nul\0", "b"], warn)).toEqual(["a", "b"]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("is silent on a clean list", () => {
    const warn = vi.fn();
    expect(readQuickPrompts(["/impeccable audit", "two\nlines"], warn)).toEqual(["/impeccable audit", "two\nlines"]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("answers none for what is no list, with a warning", () => {
    const warn = vi.fn();
    expect(readQuickPrompts({}, warn)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("keeps no more than the limit", () => {
    expect(readQuickPrompts(Array.from({ length: QUICK_PROMPTS_MAX + 1 }, (_, i) => `p${i}`))).toHaveLength(QUICK_PROMPTS_MAX);
  });
});

describe("QuickPromptsBody", () => {
  it("accepts slash commands and several lines, trimming each", () => {
    expect(QuickPromptsBody.parse([" /impeccable audit ", "two\nlines"])).toEqual(["/impeccable audit", "two\nlines"]);
  });

  it.each([
    ["a blank one", [" \n"]],
    ["one over the limit", ["x".repeat(QUICK_PROMPT_MAX + 1)]],
    ["a NUL", ["a\0b"]],
    ["a repeat, once trimmed", ["a", " a"]],
    ["too many", Array.from({ length: QUICK_PROMPTS_MAX + 1 }, (_, i) => `p${i}`)],
  ])("refuses %s", (_label, list) => {
    expect(QuickPromptsBody.safeParse(list).success).toBe(false);
  });
});
