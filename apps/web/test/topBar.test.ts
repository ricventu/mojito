import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// What the top bar does over a terminal, read from the source as in safeArea.test.ts: the tests run
// in node, with no DOM to render it in.
const root = join(__dirname, "..");
const code = (path: string) =>
  readFileSync(join(root, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the top bar over a session", () => {
  it("leaves the session on screen out of the waiting pill", () => {
    expect(code("src/components/WaitingPill.tsx")).toContain("othersWaiting(");
    expect(code("src/components/TopBar.tsx")).toContain("<WaitingPill except={session} />");
  });

  it("sends Home where the page says", () => {
    expect(code("src/components/TopBar.tsx")).toMatch(/page\.id === "home" \? homeHref : page\.href/);
  });

  it("the terminal shows it from the sidebar's width, never with the keyboard up", () => {
    const page = code("src/components/terminal/TerminalPage.tsx");
    expect(page).toContain("const topBar = sidebar.wide && !band.open;");
    expect(page).toContain("const docked = topBar && sidebar.visible;");
    expect(page).toMatch(/\{topBar && \(?\s*<TopBar/);
  });

  it("New ticket and New session are the bar's, not the sidebar's", () => {
    expect(code("src/components/sidebar/SessionSidebar.tsx")).not.toMatch(/useNewTicket|useNewSession/);
  });
});
