import { wrapGlue, type BufferLike, type BufferLineLike } from "./terminalText";

/*
 * What the human has typed in claude's input box, to make a quick prompt of it (RIC-671). claude never
 * says it: it can only be read off the screen, so this follows how claude draws the box (2.1.358):
 *
 *   ────────────────────────────      ─── ↑ 21 more ──────────────   (a prompt taller than the box)
 *   ❯ Read the ticket … to start        row 22
 *     with brainstorming or …           row 23
 *   ────────────────────────────      ────────────────────────────
 *     status lines
 *
 * Anything drawn otherwise is null, never a guess: better an empty form than a dialog's text in it.
 */

export interface InputBufferLike extends BufferLike {
  getLine(y: number): (BufferLineLike & { getCell(x: number): { isDim(): number } | undefined }) | undefined;
}

export interface ClaudeInput {
  text: string;
  /** What is typed but not on screen: a collapsed paste or image, or the top of a tall prompt. */
  missing: "paste" | "cut" | null;
}

/** One of the box's two rules, which may carry a title or the count of the rows out of sight. */
const RULE = /^─{3,}( .+ ─+)?$/;
const HIDDEN_ROWS = /[↑↓] \d+ more/;
/** The box's first row: a no-break space follows the mark, unlike a menu's `❯ 1.`. `!` is bash mode. */
const PROMPT = /^([❯!])\u00a0/;
/** What claude shows for a paste of several lines, or an image. The text behind it is not on screen. */
const LABEL = /\[(?:Pasted text|Image) #\d+/;
/** The columns taken by the prompt mark, and kept free on each side of the rows under it. */
const MARGIN = 2;

const rowText = (buffer: InputBufferLike, y: number) => buffer.getLine(y)?.translateToString(false) ?? "";

/** The box's two rules, and its mark when its first row is on screen; null when no box is. */
function findBox(buffer: InputBufferLike): { top: number; bottom: number; mark: string | undefined } | null {
  const row = (y: number) => rowText(buffer, y);
  const ruleAbove = (from: number) => {
    let y = from;
    while (y >= 0 && !RULE.test(row(y).trimEnd())) y--;
    return y;
  };
  const bottom = ruleAbove(buffer.length - 1);
  const top = ruleAbove(bottom - 1);
  if (top < 0) return null;

  const mark = PROMPT.exec(row(top + 1))?.[1];
  if (!mark && !/↑ \d+ more/.test(row(top))) return null;
  for (let y = mark ? top + 2 : top + 1; y < bottom; y++) {
    if (row(y).slice(0, MARGIN).trim() !== "") return null;
  }
  return { top, bottom, mark };
}

/**
 * How much of the terminal's foot claude's input box takes, in px, the status lines under it included;
 * 0 with no box on screen. At most half of what is `visible`: a toast above it has to fit too.
 */
export function claudeInputHeight(buffer: InputBufferLike, { rowHeight, visible }: { rowHeight: number; visible: number }): number {
  const box = findBox(buffer);
  return box ? Math.round(Math.min((buffer.length - box.top) * rowHeight, visible / 2)) : 0;
}

/** What is typed in claude's input box, or null when no box is on screen. */
export function readClaudeInput(buffer: InputBufferLike, cols: number): ClaudeInput | null {
  const box = findBox(buffer);
  if (!box) return null;
  const { top, bottom, mark } = box;
  const rows: string[] = [];
  for (let y = top + 1; y < bottom; y++) rows.push(typed(buffer, y, cols));

  const width = cols - 2 * MARGIN;
  let text = rows[0] ?? "";
  for (let i = 1; i < rows.length; i++) text += glue(rows[i - 1], rows[i], width) + rows[i];
  text = text.trimEnd();
  if (mark === "!" && text !== "") text = `!${text}`;
  const cut = HIDDEN_ROWS.test(rowText(buffer, top)) || HIDDEN_ROWS.test(rowText(buffer, bottom));
  return { text, missing: cut ? "cut" : LABEL.test(text) ? "paste" : null };
}

/** A row's text up to the first dim cell: what is dim is claude's own suggestion. */
function typed(buffer: InputBufferLike, y: number, cols: number): string {
  const line = buffer.getLine(y);
  if (!line) return "";
  let end = MARGIN;
  while (end < cols && !line.getCell(end)?.isDim()) end++;
  return line.translateToString(false, MARGIN, end).trimEnd();
}

/** What stood between two rows: nothing in a word claude cut, a space where it wrapped, else a line break. */
function glue(row: string, next: string, width: number): string {
  if (row === "" || next === "" || next.startsWith(" ")) return "\n";
  const wrapped = wrapGlue(row, next, width);
  if (wrapped === null) return "\n";
  // A word is only ever cut at the box's edge: the row after a cut one may be just as long.
  return row.length < width ? " " : wrapped;
}
