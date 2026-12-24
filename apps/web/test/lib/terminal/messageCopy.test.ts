import { describe, expect, it } from "vitest";
import { codeTap, codeText, messageHtml, type HtmlNode } from "@/lib/terminal/messageCopy";

/** A DOM node, as much of it as `messageHtml` reads. */
const text = (value: string): HtmlNode => ({ nodeType: 3, nodeName: "#text", textContent: value, childNodes: [] });
const el = (name: string, attrs: Record<string, string>, ...children: (HtmlNode | string)[]): HtmlNode => ({
  nodeType: 1,
  nodeName: name.toUpperCase(),
  textContent: null,
  childNodes: children.map((c) => (typeof c === "string" ? text(c) : c)),
  getAttribute: (attr) => attrs[attr] ?? null,
});

describe("messageHtml", () => {
  it("keeps the formatting and drops Mojito's own classes and styles", () => {
    const root = el("div", { class: "prose" }, el("p", { class: "x", style: "color:red" }, "a ", el("strong", {}, "b")));
    expect(messageHtml(root)).toBe("<p>a <strong>b</strong></p>");
  });

  it("keeps a link's address, on links alone", () => {
    const root = el("div", {}, el("p", { href: "https://no.dev" }, el("a", { href: "https://a.dev", target: "_blank" }, "a")));
    expect(messageHtml(root)).toBe('<p><a href="https://a.dev">a</a></p>');
  });

  it("leaves out what is marked, with all it holds", () => {
    const button = el("button", { "data-copy-skip": "" }, "Copy");
    expect(messageHtml(el("div", {}, el("div", {}, el("pre", {}, el("code", {}, "ls")), button)))).toBe("<pre><code>ls</code></pre>");
  });

  it("puts a wrapper's content in its place", () => {
    expect(messageHtml(el("div", {}, el("div", {}, el("table", {}, el("tr", {}, el("td", {}, "1"))))))).toBe(
      "<table><tr><td>1</td></tr></table>",
    );
    expect(messageHtml(el("p", {}, el("span", {}, "[alt]")))).toBe("<p>[alt]</p>");
  });

  it("escapes text and addresses: code reads the same, never as markup", () => {
    expect(messageHtml(el("p", {}, 'Map<T> & "x"'))).toBe("<p>Map&lt;T&gt; &amp; &quot;x&quot;</p>");
    expect(messageHtml(el("a", { href: 'https://a.dev/?a=1&b="' }, "a"))).toBe('<a href="https://a.dev/?a=1&amp;b=&quot;">a</a>');
  });

  it("keeps where a list starts: steps with commands between them stay 1, 2, 3", () => {
    expect(messageHtml(el("div", {}, el("ol", { start: "2" }, el("li", {}, "b"))))).toBe('<ol start="2"><li>b</li></ol>');
    expect(messageHtml(el("ol", {}, el("li", {}, "a")))).toBe("<ol><li>a</li></ol>");
  });

  it("says which tasks of a checklist are done", () => {
    const box = (checked: boolean): HtmlNode => ({ ...el("input", { type: "checkbox" }), checked });
    expect(messageHtml(el("ul", {}, el("li", {}, box(true), " a"), el("li", {}, box(false), " b")))).toBe(
      "<ul><li>[x] a</li><li>[ ] b</li></ul>",
    );
  });

  it("closes no empty tag, and ignores a comment", () => {
    const comment: HtmlNode = { nodeType: 8, nodeName: "#comment", textContent: "no", childNodes: [] };
    expect(messageHtml(el("p", {}, "a", el("br", {}), "b", comment))).toBe("<p>a<br>b</p>");
    expect(messageHtml(el("div", {}, el("hr", {})))).toBe("<hr>");
  });
});

describe("codeText", () => {
  it("drops the last newline alone, keeping the block's own spacing", () => {
    expect(codeText("  a\n\n  b\n")).toBe("  a\n\n  b");
    expect(codeText("a\n\n")).toBe("a\n");
    expect(codeText("make deploy")).toBe("make deploy");
  });
});

describe("codeTap", () => {
  it("copies on a plain tap on inline code", () => {
    expect(codeTap({ inLink: false, inBlock: false, selecting: false })).toBe(true);
  });

  it("leaves a link to open, a block to its button and a selection alone", () => {
    expect(codeTap({ inLink: true, inBlock: false, selecting: false })).toBe(false);
    expect(codeTap({ inLink: false, inBlock: true, selecting: false })).toBe(false);
    expect(codeTap({ inLink: false, inBlock: false, selecting: true })).toBe(false);
  });
});
