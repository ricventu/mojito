import { describe, expect, it } from "vitest";
import { claudeInputHeight, readClaudeInput, type InputBufferLike } from "@/lib/terminal/claudeInput";

const COLS = 60;
const RULE = "─".repeat(COLS);
/** What follows claude's prompt character: a no-break space, unlike a menu's `❯ 1.`. */
const NB = "\u00a0";
/** Marks where a row turns dim, as claude draws its own suggestion. */
const DIM = "\u0001";

/** A screen as tmux paints it: hard rows padded with written spaces, `DIM` starting a dim run. */
function screen(...rows: string[]): InputBufferLike {
  const lines = rows.map((row) => {
    const dimAt = row.indexOf(DIM);
    const text = row.replace(DIM, "");
    const cells = text.padEnd(COLS);
    return {
      isWrapped: false,
      translateToString: (_trim?: boolean, start = 0, end = COLS) => cells.slice(start, end),
      getCell: (x: number) => (x < COLS ? { isDim: () => (dimAt >= 0 && x >= dimAt && x < text.length ? 1 : 0) } : undefined),
    };
  });
  return { length: lines.length, getLine: (y) => lines[y] };
}

const above = ["● Done.", "  1. Merge", ""];
const status = ["  ⏵⏵ auto mode on (shift+tab to cycle)", "  ? for shortcuts"];
/** claude's screen with this in its input box. */
const box = (rows: string[], top = RULE) => readClaudeInput(screen(...above, top, ...rows, RULE, ...status), COLS);

describe("readClaudeInput", () => {
  it("reads what is typed", () => {
    expect(box([`❯${NB}short prompt`])).toEqual({ text: "short prompt", missing: null });
  });

  it("joins the rows claude wrapped", () => {
    expect(box([`❯${NB}Read the ticket from Linear and decide whether to start`, "  with brainstorming or with a plan for it"])).toEqual({
      text: "Read the ticket from Linear and decide whether to start with brainstorming or with a plan for it",
      missing: null,
    });
  });

  it("joins a word cut across rows without a space, and the word after it with one", () => {
    const url = `https://example.com/${"a".repeat(90)}`;
    expect(box([`❯${NB}${url.slice(0, 56)}`, `  ${url.slice(56)}`, "  end"])?.text).toBe(`${url} end`);
  });

  it("keeps the human's own line breaks, blank lines and indents", () => {
    expect(box([`❯${NB}first line`, "    indented second", "", "  fourth"])?.text).toBe("first line\n  indented second\n\nfourth");
  });

  it("takes claude's dim suggestion for what it is", () => {
    expect(box([`❯${NB}${DIM}Try "write a test for board.test.ts"`])).toEqual({ text: "", missing: null });
    expect(box([`❯${NB}/rev${DIM}iew`])?.text).toBe("/rev");
  });

  it("is empty for an empty box", () => {
    expect(box([`❯${NB}`])).toEqual({ text: "", missing: null });
  });

  it("says when a prompt taller than the box is cut", () => {
    expect(box(["  row 22", "  row 23"], `─── ↑ 21 more ${"─".repeat(46)}`)).toEqual({ text: "row 22\nrow 23", missing: "cut" });
  });

  it("says when a paste or an image is only a label", () => {
    expect(box([`❯${NB}[Pasted text #1 +3 lines]`])).toEqual({ text: "[Pasted text #1 +3 lines]", missing: "paste" });
    expect(box([`❯${NB}see [Image #2]`])?.missing).toBe("paste");
  });

  it("gives bash mode its mark back", () => {
    expect(box([`!${NB} ls`])?.text).toBe("! ls");
    expect(box([`!${NB}`])?.text).toBe("");
  });

  it("reads the box under a titled rule", () => {
    expect(box([`❯${NB}hi`], `${"─".repeat(40)} my session ──`)?.text).toBe("hi");
  });

  it.each([
    ["a question", screen(RULE, " Bash command", "", " Do you want to proceed?", " ❯ 1. Yes", "   2. No")],
    ["a menu between two rules", screen(RULE, "❯ 1. Yes", "  2. No", RULE)],
    ["text between two rules", screen(RULE, "  Welcome to Claude Code", RULE)],
    ["a screen with no rule", screen(`❯${NB}hi`)],
    ["one rule only", screen(`❯${NB}hi`, RULE)],
    ["an empty terminal", screen()],
  ])("is null for %s", (_label, buffer) => {
    expect(readClaudeInput(buffer, COLS)).toBeNull();
  });
});

describe("claudeInputHeight", () => {
  const rowHeight = 17;
  const height = (buffer: InputBufferLike, visible = 1000) => claudeInputHeight(buffer, { rowHeight, visible });

  it("goes from the bottom of the screen to the box's top rule, status lines included", () => {
    expect(height(screen(...above, RULE, `❯${NB}hi`, RULE, ...status))).toBe(5 * rowHeight);
    expect(height(screen(...above, RULE, `❯${NB}hi`, "  more", "  rows", RULE, ...status))).toBe(7 * rowHeight);
  });

  it("is 0 without a box", () => {
    expect(height(screen(RULE, "❯ 1. Yes", "  2. No", RULE))).toBe(0);
    expect(height(screen())).toBe(0);
  });

  it("is never more than half of what is visible, so a toast above it stays on screen", () => {
    expect(height(screen(...above, RULE, `❯${NB}hi`, RULE, ...status), 100)).toBe(50);
  });

  it("is a whole number of pixels", () => {
    expect(claudeInputHeight(screen(RULE, `❯${NB}hi`, RULE), { rowHeight: 16.6, visible: 1000 })).toBe(50);
  });
});
