/**
 * Reads the terminal's buffer back out as plain text, for a surface a phone can
 * actually select from.
 *
 * **Why this exists at all.** Nothing in the terminal itself can be selected on
 * a phone, and every reason is independent of the others:
 *
 * - claude's TUI turns on mouse tracking, so xterm disables its own selection
 *   service for the duration (see `terminalOptions.ts` — the Mac's way back in
 *   is Option+drag, and there is no touch equivalent of holding a modifier);
 * - a touch drag produces no mouse events for that service to read even when it
 *   is enabled, and Mojito's own capture-phase `touchmove` handler plus
 *   `touch-action: none` on `.xterm` turn every drag into a scroll;
 * - native browser selection is off regardless: xterm.css sets
 *   `.xterm { user-select: none }` and xterm's always-on `mousedown` listener
 *   calls `preventDefault()` unconditionally;
 * - and the DOM renderer's rows are not a text surface either: xterm.css makes
 *   them unselectable, so there is nothing to long-press in the first place.
 *
 * Changing the renderer fixes none of the first three. So the fix is
 * the one the composer already established in the other direction: **give iOS
 * a real text surface** and let its own long-press → "Copy" do the work.
 * What claude said is copied from its own conversation instead (`messages.ts`);
 * this is for everything else on screen.
 *
 * The pure half of the usual split (cf. `resolveInitialToken` ÷ `useToken`):
 * the buffer is structural, so this is testable in the node-only vitest setup
 * with no xterm and no DOM.
 */

/** Just the half of xterm's `IBufferLine` this reads. */
export interface BufferLineLike {
  /** True when this row is the continuation of the row above it. */
  readonly isWrapped: boolean;
  translateToString(trimRight?: boolean, startColumn?: number, endColumn?: number): string;
}

/** Just the half of xterm's `IBuffer` this reads. */
export interface BufferLike {
  readonly length: number;
  getLine(y: number): BufferLineLike | undefined;
}

const isBlank = (s: string) => s.trim().length === 0;

/**
 * What opens a block and fills its margin: `● `, `⎿  `, `- `, `1. `, `※ ` — one symbol or
 * a list number, then spaces. A word never matches (`I rebased` is no marker).
 */
const MARKER = /^(?:[^\p{L}\p{N}\s]|\d{1,3}[.)])\s+/u;
/** A row of the TUI's own drawing (the input box's rules), never text. */
const RULE = /^[\s\u2500-\u257f]+$/;

/** A row of claude's diff view: its line-number gutter, then a space, `+` or `-`. */
const GUTTER = /^\s+\d+ [ +-] /;

const leading = (s: string) => s.length - s.trimStart().length;

/** Where the text of `row` starts: past its indent, and past a marker if it opens with one. */
function textIndent(row: string): number {
  const own = leading(row);
  return own + (MARKER.exec(row.slice(own))?.[0].length ?? 0);
}

/**
 * What a program that word-wraps at `width` left out between two rows of text (no margins):
 * `" "` at a break between words, `""` inside a word cut where the row ended, or null for a
 * real line break.
 *
 * claude (Ink's wrap-ansi) breaks a paragraph before the first word that does not fit, and
 * cuts only a word longer than the whole width. So a break was a wrap when `next`'s first word
 * would not have fitted on `row`; and the two halves of a cut word together are longer than any
 * row could hold.
 */
export function wrapGlue(row: string, next: string, width: number): "" | " " | null {
  const lastWord = row.slice(row.lastIndexOf(" ") + 1);
  const firstWord = next.split(" ")[0];
  if (lastWord.length + firstWord.length > width) return "";
  return row.length + 1 + firstWord.length > width ? " " : null;
}

/**
 * How `next` continues `row` if a program word-wrapped them at `cols` (`wrapGlue`), or null: they
 * must be text, and `next` must sit at the indent where `row`'s text starts.
 */
function seam(row: string, next: string, cols: number): string | null {
  if (isBlank(row) || isBlank(next) || RULE.test(row) || RULE.test(next) || row.endsWith("…")) return null;
  const indent = textIndent(row);
  if (leading(next) !== indent || MARKER.test(next.slice(indent))) return null;
  return wrapGlue(row.slice(indent), next.slice(indent), cols - indent);
}

/**
 * The whole active buffer as text: rows joined by newlines, wrapped rows joined
 * to what they continue, each line's right-hand padding trimmed, and the blank
 * rows at either end dropped.
 *
 * `length` covers the scrollback too, which is deliberate and needs no branch:
 * the alternate screen buffer (claude's TUI, and anything else full-screen) has
 * none, so there it is exactly the visible screen; a plain shell session gets
 * its history as well, which is the output most worth copying.
 *
 * Blank rows are trimmed only at the ends. A TUI leaves whole bands of them —
 * above its box, and below its input line — but a blank line *between* two
 * lines of output is the author's and is kept.
 *
 * `cols` is the pane's width: rows a program word-wrapped there are joined back
 * into the line they were (`seam`). xterm's own wrap flag never covers them —
 * tmux places the cursor on every row — and copied row by row a paragraph on a
 * phone came out as a column of short lines. Known limit: a code line that
 * nearly fills the pane, followed by one at the same indent, reads as wrapped.
 */
export function bufferText(buffer: BufferLike, cols: number): string {
  const rows: (BufferLineLike | undefined)[] = [];
  for (let y = 0; y < buffer.length; y++) rows.push(buffer.getLine(y));

  const lines: string[] = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    // `trimRight` here drops only the cells nothing ever wrote to (see the note
    // below on why that is not the padding) — and not even those when the next
    // row continues this one, since it is then full to the last cell and every
    // trailing space belongs to the text.
    const continued = rows[y + 1]?.isWrapped === true;
    const text = row ? row.translateToString(!continued) : "";
    // A wrapped first row has had its predecessor scrolled out of the
    // scrollback: there is nothing to join it to, so it starts a line.
    if (row?.isWrapped && lines.length > 0) lines[lines.length - 1] += text;
    else lines.push(text);
  }

  // Trim each line's right-hand padding **here**, because xterm will not:
  // `translateToString(true)` stops at the last cell with content
  // (`getTrimmedLength`), and a space character *is* content — so the spaces
  // tmux paints its pane with survive it. Left in, every line comes out the
  // full width of the pane, and the paste re-wraps wherever it lands, which
  // reads as the copy having invented line breaks.
  //
  // Per assembled line rather than per row, so the seam inside a joined line
  // keeps its spaces: they are in the middle of the text, not at the end of it.
  const drawn = lines.map((l) => l.replace(/[^\S\n]+$/, ""));

  // Then join what a program wrapped. Each seam is decided on the two rows as
  // drawn, so a run of wrapped rows chains into one line. claude's diff view is
  // left alone: it cuts code by the character at a box narrower than the pane,
  // and nothing tells a cut from a word break there. It runs from a gutter row
  // through the rows indented past that gutter.
  const inDiff: boolean[] = [];
  let gutter = -1;
  for (const row of drawn) {
    if (GUTTER.test(row)) gutter = leading(row);
    else if (gutter >= 0 && (isBlank(row) || leading(row) <= gutter)) gutter = -1;
    inDiff.push(gutter >= 0);
  }
  const trimmed: string[] = [];
  for (let y = 0; y < drawn.length; y++) {
    const glue = y > 0 && !inDiff[y - 1] && !inDiff[y] ? seam(drawn[y - 1], drawn[y], cols) : null;
    if (glue === null) trimmed.push(drawn[y]);
    else trimmed[trimmed.length - 1] += glue + drawn[y].trimStart();
  }

  let start = 0;
  let end = trimmed.length;
  while (start < end && isBlank(trimmed[start])) start += 1;
  while (end > start && isBlank(trimmed[end - 1])) end -= 1;
  return trimmed.slice(start, end).join("\n");
}
