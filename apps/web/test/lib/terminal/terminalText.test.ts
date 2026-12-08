import { describe, it, expect } from "vitest";
import { bufferText, type BufferLike, type BufferLineLike } from "@/lib/terminal/terminalText";

/**
 * A fake buffer line, faithful to the one thing about xterm's own that matters
 * here: `trimRight` trims **only cells that were never written**
 * (`getTrimmedLength` stops at the last cell with `HAS_CONTENT_MASK`, and a
 * space character is content). tmux paints its pane with real spaces, so a
 * row's right-hand padding survives `translateToString(true)` — which is the
 * bug this fake used to hide by trimming with a regex of its own.
 *
 * So: `text` is what the app wrote, kept verbatim. `blankCells` is the tail of
 * never-written cells after it, which is what `trimRight` may drop.
 */
function line(text: string, isWrapped = false, blankCells = 0): BufferLineLike {
  const nulls = " ".repeat(blankCells);
  return {
    isWrapped,
    translateToString: (trimRight?: boolean) => (trimRight ? text : text + nulls),
  };
}

/** `rows` positionally; a `null` stands for a line xterm has no record of. */
function buffer(rows: (BufferLineLike | null)[]): BufferLike {
  return { length: rows.length, getLine: (y) => rows[y] ?? undefined };
}

/** A pane wide enough that none of the short rows below reads as wrapped. */
const COLS = 80;

/** A screen as tmux paints it: one hard row per line, padded with written spaces. */
function screen(text: string, cols: number): BufferLike {
  return buffer(text.split("\n").map((row) => line(row.padEnd(cols))));
}

describe("bufferText", () => {
  it("is empty for a buffer with no lines", () => {
    expect(bufferText(buffer([]), COLS)).toBe("");
  });

  it("is empty for a buffer holding nothing but blank rows", () => {
    // "   " is a row tmux painted with real spaces: blank to a reader, content
    // as far as xterm is concerned.
    expect(bufferText(buffer([line(""), line("   "), line("")]), COLS)).toBe("");
  });

  it("joins rows with newlines", () => {
    expect(bufferText(buffer([line("first"), line("second")]), COLS)).toBe("first\nsecond");
  });

  it("trims the padding off the right of a row", () => {
    // Every row is `cols` cells wide, so all but the longest carry trailing
    // blanks. Copying them would paste a rectangle of spaces — and worse, a
    // line padded to `cols` re-wraps wherever it is pasted, which reads as the
    // copy having invented line breaks.
    //
    // These are spaces tmux *wrote*, so xterm keeps them: `trimRight` only
    // drops never-written cells. Trimming them is this module's job.
    expect(bufferText(buffer([line("claude   ")]), COLS)).toBe("claude");
    expect(bufferText(buffer([line("claude", false, 44)]), COLS)).toBe("claude");
  });

  it("drops the blank rows at the top and bottom but keeps the ones between", () => {
    // A TUI leaves whole bands of empty rows — above its box, and below its
    // input line. The blank line inside the output is the author's, not padding.
    const rows = [line(""), line("one"), line(""), line("two"), line(""), line("")];
    expect(bufferText(buffer(rows), COLS)).toBe("one\n\ntwo");
  });

  it("joins a wrapped row onto the row it continues, without a newline", () => {
    // The reason for copying at all is usually a path or a URL, which is
    // exactly what a terminal breaks across rows. A newline in the middle of
    // one makes the paste useless.
    const rows = [line("/Users/ric/code/very/long"), line("/path/to/file.ts", true)];
    expect(bufferText(buffer(rows), COLS)).toBe("/Users/ric/code/very/long/path/to/file.ts");
  });

  it("keeps the spaces at the end of a row that its next row continues", () => {
    // Trimming here would eat a space that is part of the text, not padding:
    // the row is full, so there is no padding to trim.
    const rows = [line("git commit -m "), line("'msg'", true)];
    expect(bufferText(buffer(rows), COLS)).toBe("git commit -m 'msg'");
  });

  it("joins a run of three wrapped rows into one line", () => {
    const rows = [line("aaa"), line("bbb", true), line("ccc", true), line("ddd")];
    expect(bufferText(buffer(rows), COLS)).toBe("aaabbbccc\nddd");
  });

  it("starts a line on a wrapped row with nothing before it", () => {
    // The first row of the buffer can be marked wrapped: its predecessor has
    // been scrolled out of the scrollback. There is nothing to join it to.
    expect(bufferText(buffer([line("tail of a line", true), line("next")]), COLS)).toBe("tail of a line\nnext");
  });

  it("leaves no row padded to the pane width", () => {
    // The shape of the bug as it was reported: every row of a 20-column pane
    // came out padded to 20, so the paste re-wrapped at every line and looked
    // like it had invented breaks. tmux writes those spaces; xterm keeps them.
    const rows = [line("a note".padEnd(20)), line("across two rows".padEnd(20))];
    expect(bufferText(buffer(rows), COLS)).toBe("a note\nacross two rows");
  });

  it("trims the end of a joined line but not the seam inside it", () => {
    const rows = [line("git commit -m "), line("'msg'   ", true)];
    expect(bufferText(buffer(rows), COLS)).toBe("git commit -m 'msg'");
  });

  it("treats a line xterm has no record of as blank", () => {
    expect(bufferText(buffer([line("one"), null, line("two")]), COLS)).toBe("one\n\ntwo");
  });

  describe("rows a program wrapped", () => {
    // claude word-wraps its own prose at the pane width and ends every row with a
    // real line break: tmux places the cursor on each row, so xterm never marks one
    // as wrapped. Copied row by row, a paragraph on a 49-column phone came out as a
    // column of short lines. Captured from a live pane (ai-tonic, 2026-12-08).
    const CAPTURE = [
      "● I rebased the branch onto the latest main, and",
      "  all checks pass on the rebased tree.",
      "",
      "  - Rebase: all five commits applied with no",
      "    conflicts. main was 40 commits ahead, mostly",
      "    the landing API client and removing Ziggy and",
      "    mfb.",
      "  - Checks: make test passed the build and the",
      "    SEO suite. The type-check failed the first",
      "    time, on a missing",
      "    app/api/revalidate/route.js. That error came",
      "    from my old build output.",
      "",
      "  What's making you want to replace MDXEditor",
      "  now?",
      "",
      "  1. Merge back to main locally",
      "  2. Push and create a merge request",
      "  3. Keep the branch as-is (I'll handle it later)",
    ].join("\n");

    it("joins a paragraph claude wrapped back into one line", () => {
      expect(bufferText(screen(CAPTURE, 49), 49)).toBe(
        [
          "● I rebased the branch onto the latest main, and all checks pass on the rebased tree.",
          "",
          "  - Rebase: all five commits applied with no conflicts. main was 40 commits ahead, mostly the landing API client and removing Ziggy and mfb.",
          "  - Checks: make test passed the build and the SEO suite. The type-check failed the first time, on a missing app/api/revalidate/route.js. That error came from my old build output.",
          "",
          "  What's making you want to replace MDXEditor now?",
          "",
          "  1. Merge back to main locally",
          "  2. Push and create a merge request",
          "  3. Keep the branch as-is (I'll handle it later)",
        ].join("\n"),
      );
    });

    it("keeps a short line's break: the next word would have fitted after it", () => {
      // The author's own line break, not a wrap.
      const text = "  Done.\n  Next I will run the tests.";
      expect(bufferText(screen(text, 49), 49)).toBe(text);
    });

    it("keeps a break where the indent changes", () => {
      const text = "  - Checks: make test passed the build and the\n  SEO suite.";
      expect(bufferText(screen(text, 49), 49)).toBe(text);
    });

    it("joins a word broken mid-way without a space", () => {
      // A word longer than the pane is cut where the row ends.
      const text = "● MR aperta: https://gitlab.com/factorybook/Gesti\n  onaleCooperativeMvp/-/merge_requests/6";
      expect(bufferText(screen(text, 49), 49)).toBe(
        "● MR aperta: https://gitlab.com/factorybook/GestionaleCooperativeMvp/-/merge_requests/6",
      );
    });

    it("joins a URL hard-wrapped inside a margin", () => {
      // claude's MCP auth prompt: a 2-cell indent and a 2-cell right margin.
      const text = [
        "  https://claude.ai/api/organizations/02960d4e-",
        "  e57a-4499-8561-5c5199aa6328/mcp/start-auth/mc",
        "  psrv_01VTuVZBNxRRAJzX5tNk6Kmb?product_surface",
        "  =cli",
      ].join("\n");
      expect(bufferText(screen(text, 49), 49)).toBe(
        "  https://claude.ai/api/organizations/02960d4e-e57a-4499-8561-5c5199aa6328/mcp/start-auth/mcpsrv_01VTuVZBNxRRAJzX5tNk6Kmb?product_surface=cli",
      );
    });

    it("leaves claude's diff view as drawn", () => {
      // Its code is cut at a box narrower than the pane, character by character:
      // nothing in the rows tells a cut from a word break, so none is joined.
      const text = [
        "      90    dynamic-param route with no `g",
        "          enerateStaticParams` (both `/[na",
        "      91    prerender manifest, so it is r",
        "          endered on every request with `n",
        "          o-store` and the `revalidate` ex",
        "● Done.",
      ].join("\n");
      expect(bufferText(screen(text, 49), 49)).toBe(text);
    });

    it("never joins the TUI's rules or a row claude cut short", () => {
      const rule = "─".repeat(49);
      const text = [
        "  new task? /clear … · ✔ Update installed · /r…",
        "  factorybook",
        rule,
        "❯ ",
        rule,
      ].join("\n");
      expect(bufferText(screen(text, 49), 49)).toBe(text.replace(/❯ $/m, "❯"));
    });
  });
});