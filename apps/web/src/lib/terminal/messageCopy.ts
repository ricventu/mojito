/**
 * One of claude's messages as it goes on the clipboard: `text/html` read back from what is on
 * screen, beside the Markdown as `text/plain`. The rendered page is the source because it is the
 * one place where the Markdown is already formatted; only plain structure is taken from it.
 */

/** Just the half of a DOM node this reads. */
export interface HtmlNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly textContent: string | null;
  readonly childNodes: ArrayLike<HtmlNode>;
  /** A checklist's box. */
  readonly checked?: boolean;
  getAttribute?(name: string): string | null;
}

const KEPT = new Set(
  "p h1 h2 h3 h4 h5 h6 ul ol li strong em del code pre blockquote table thead tbody tr th td a br hr".split(" "),
);
const EMPTY = new Set(["br", "hr"]);
const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

const escaped = (s: string) => s.replace(/[&<>"]/g, (c) => ENTITIES[c]);

/**
 * `root` as HTML another app can take: the tags of the formatting alone, without attributes but a
 * link's address and the number a list starts at (one split by a code block goes on counting). A
 * checklist's box, which no app would paste, becomes its Markdown. Any other element (the box a table scrolls in) gives way to its content, and one
 * marked `data-copy-skip` (a Copy button) goes with all it holds.
 */
export function messageHtml(root: HtmlNode): string {
  if (root.nodeType === 3) return escaped(root.textContent ?? "");
  if (root.nodeType !== 1 || root.getAttribute?.("data-copy-skip") != null) return "";
  const tag = root.nodeName.toLowerCase();
  if (tag === "input") return root.checked ? "[x]" : "[ ]";
  const content = Array.from(root.childNodes, messageHtml).join("");
  if (!KEPT.has(tag)) return content;
  if (EMPTY.has(tag)) return `<${tag}>`;
  const name = tag === "a" ? "href" : tag === "ol" ? "start" : null;
  const value = name && root.getAttribute?.(name);
  return `<${tag}${value ? ` ${name}="${escaped(value)}"` : ""}>${content}</${tag}>`;
}

/** A code block's text as it was written: the renderer ends it with a newline of its own. */
export function codeText(raw: string): string {
  return raw.replace(/\n$/, "");
}

/**
 * Whether a tap on code copies it: inline code does, being the hardest thing to select with a
 * thumb. Not in a link (the tap opens it) nor in a block (it has a button), nor when the tap is the
 * end of a selection.
 */
export function codeTap({ inLink, inBlock, selecting }: { inLink: boolean; inBlock: boolean; selecting: boolean }): boolean {
  return !inLink && !inBlock && !selecting;
}
