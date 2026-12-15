import { describe, expect, it } from "vitest";
import { CLOSING_MAX, closingText } from "../../src/sessions/closingText";

describe("closingText", () => {
  it("returns a short message as plain text", () => {
    expect(closingText("## Done\n\n- **All** tests `pass`.\n- See [the PR](https://x.y/1).")).toBe("Done All tests pass. See the PR.");
  });

  it("keeps the end of a long message, so a closing question survives", () => {
    const out = closingText(`${"word ".repeat(200)}\n\nWhich one do you want?`)!;
    expect(out.startsWith("…word")).toBe(true);
    expect(out.endsWith("Which one do you want?")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(CLOSING_MAX + 1);
  });

  it("drops a fenced block when there is text, keeps its content when there is nothing else", () => {
    expect(closingText("Run this:\n```sh\nmake deploy\n```\nReady?")).toBe("Run this: Ready?");
    expect(closingText("```sh\nmake deploy\n```")).toBe("make deploy");
  });

  it("leaves snake_case and numbered options alone", () => {
    expect(closingText("1. use last_message\n2. use_other")).toBe("1. use last_message 2. use_other");
  });

  it("cuts one endless word rather than returning nothing", () => {
    expect(closingText("x".repeat(400))).toBe(`…${"x".repeat(CLOSING_MAX)}`);
  });

  it.each(["", "  \n ", "```\n```"])("is null for %j", (text) => expect(closingText(text)).toBeNull());

  it("drops table rules, psql's too", () => {
    expect(closingText("id | name\n----+------\n 1 | Ada\n\nKeep her?")).toBe("id name 1 Ada Keep her?");
    expect(closingText("| a | b |\n|:---|---:|\n| 1 | 2 |")).toBe("a b 1 2");
  });

  // It runs inside the Stop hook, on the server's one thread: a rule that backtracked over the dashes
  // took four times longer every four of them, and froze every terminal.
  it("takes no time over a long line of dashes with words after it", () => {
    const started = performance.now();
    expect(closingText(`${"-".repeat(5000)} Summary\nAll done?`)).toMatch(/Summary All done\?$/);
    expect(performance.now() - started).toBeLessThan(200);
  });
});
