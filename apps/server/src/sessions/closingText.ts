/** How much of a message is kept: two or three sentences, enough for a row on Home. */
export const CLOSING_MAX = 300;

const FENCE = /^[ \t]*(```|~~~)[^\n]*\n([\s\S]*?)(?:^[ \t]*\1[ \t]*$|$(?![\s\S]))/gm;

/** Markdown marks removed, words kept. Regexes, not a parser: a stray mark left in costs nothing. */
function plain(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, "")
    // A table's rule, Markdown's or psql's: one class over the whole line, never a repeat inside a
    // repeat, which backtracked for hours over a long line of dashes and froze the server.
    .replace(/^[ \t]*[-|:+][-|:+ \t]*$/gm, (line) => (line.includes("---") ? "" : line))
    .replace(/^[ \t]*[-*+][ \t]+/gm, "")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|[^\w*])\*([^\s*][^*\n]*)\*(?!\w)/g, "$1$2")
    .replace(/(^|\W)__([^_]+)__(?!\w)/g, "$1$2")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The end of one of claude's messages as plain text, for a session's row: null when nothing is
 * left. The end, because that is where a question sits: cut at the start, "Which one do you want?"
 * was lost. Code blocks go, unless the message is nothing else.
 */
export function closingText(markdown: string): string | null {
  const text = plain(markdown.replace(FENCE, "\n")) || plain(markdown.replace(FENCE, "$2"));
  if (text === "") return null;
  if (text.length <= CLOSING_MAX) return text;
  const tail = text.slice(-CLOSING_MAX);
  // Already at a word's start, or on from the next one; a single endless word is cut anywhere.
  const space = text[text.length - CLOSING_MAX - 1] === " " ? -1 : tail.indexOf(" ");
  return `…${tail.slice(space + 1)}`;
}
