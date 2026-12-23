import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// How Home's project blocks are put together, read from the source as in topBar.test.ts: the tests
// run in node, with no DOM to render them in.
const root = join(__dirname, "..");
const code = (path: string) =>
  readFileSync(join(root, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("Home's project blocks", () => {
  it("a block's heading stays under the top bar, on the page's own ground", () => {
    expect(code("src/components/home/BlockHeading.tsx")).toMatch(/sticky top-\[var\(--top-bar\)\][^"]*bg-background/);
  });

  it("j and k skip the sessions inside the blocks: the left column has them", () => {
    expect(code("src/components/home/BlockSessions.tsx")).not.toContain("data-card-focus");
    expect(code("src/components/sidebar/SessionRow.tsx")).toContain("data-card-focus");
  });

  it("the active sessions are the terminal's sidebar itself: one column, one row", () => {
    for (const page of ["home/Home", "terminal/TerminalPage"]) {
      expect(code(`src/components/${page}.tsx`), page).toContain("<SessionSidebar");
    }
    expect(code("src/components/sidebar/SessionSidebar.tsx")).toContain("<SessionRow");
  });

  it("a project's actions are on its heading only", () => {
    expect(code("src/components/home/BlockHeading.tsx")).toContain("<HeadingActions");
    expect(code("src/components/home/ProjectLine.tsx")).not.toContain("ProjectActions");
  });
});
