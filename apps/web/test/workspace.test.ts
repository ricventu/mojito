import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// How the rail, the work list and what is open beside it are put together, read from the source as in
// safeArea.test.ts: the tests run in node, with no DOM to render them in.
const root = join(__dirname, "..");
const code = (path: string) =>
  readFileSync(join(root, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the workspace", () => {
  it("has one list: a terminal and a ticket open beside it, neither draws its own", () => {
    expect(code("src/components/workspace/Workspace.tsx")).toContain("<WorkList");
    for (const detail of ["terminal/TerminalPage", "workspace/TicketPage"]) {
      expect(code(`src/components/${detail}.tsx`), detail).not.toContain("WorkList");
    }
    // Children of the one layout route: a new path never remounts the list.
    expect(code("src/routes.tsx")).toMatch(/element: <Workspace \/>,\s*children: \[\s*\{ path: "\/"[\s\S]*"\/session\/:id"[\s\S]*"\/ticket\/:id"/);
  });

  it("a project's heading stays under the list's own, on its ground", () => {
    expect(code("src/components/workspace/ProjectGroup.tsx")).toMatch(/sticky top-\[var\(--list-head\)\][^"]*bg-background/);
    expect(code("src/components/workspace/Workspace.tsx")).toContain('"--list-head"');
  });

  it("j and k reach every row", () => {
    for (const row of ["SessionRow", "TicketRow"]) expect(code(`src/components/workspace/${row}.tsx`), row).toContain("data-card-focus");
  });

  it("the rail is the shell's, on every page, and a phone has its pages in a menu", () => {
    expect(code("src/components/AppShell.tsx")).toContain("<Rail ");
    expect(code("src/components/PageHeader.tsx")).toContain("<PagesMenu");
    expect(code("src/components/workspace/ListHeader.tsx")).toContain("<PagesMenu");
  });

  it("a reply is offered only where the agent is at its prompt", () => {
    expect(code("src/components/workspace/SessionRow.tsx")).toMatch(/\{answerable && \(replying \|\| !wide\) && \(\s*<ReplyField/);
  });
});
