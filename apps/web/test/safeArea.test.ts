import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The app is full-bleed — `viewport-fit=cover` — so the layout viewport reaches the edges and
// the home indicator (in Safari, and in landscape the notch) sit *over* it; in the installed
// app too the page draws under the status bar (App.tsx fills it). Any surface that touches an
// edge and does not pay the matching inset has its
// content under the system UI (RIC-257: the toolbar and the terminal header on an
// iPhone 11). It is invisible on a desktop and in the node-only test setup alike, so
// nothing else in the tree would notice it going away: hence a test over the real files.
const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
// Comments are stripped so a comment quoting a token cannot satisfy an assertion.
const code = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("viewport", () => {
  const html = read("index.html");

  it("asks for the full screen", () => {
    expect(html).toContain("viewport-fit=cover");
  });

  // iOS 26 sizes an installed app with `black-translucent` one status bar short and paints nothing
  // below (measured: inner 848 of a 896 pt screen, `fixed; bottom: 0` at 848) and hazes the top.
  // An opaque status bar puts the web view below it, to the bottom edge.
  it("does not use the translucent status bar", () => {
    expect(html).not.toContain("black-translucent");
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style"');
  });
});

describe("safe-area tokens", () => {
  const css = read("src/index.css");

  // Aliased once in :root so the `0px` fallback is written in one place and a desktop
  // browser can render the phone geometry by overriding four values.
  it.each([
    ["--sat", "top"],
    ["--sar", "right"],
    ["--sab", "bottom"],
    ["--sal", "left"],
  ])("%s aliases the %s inset with a 0px fallback", (token, edge) => {
    expect(css).toContain(`${token}: env(safe-area-inset-${edge}, 0px)`);
  });
});

describe("surfaces that touch an edge pay for it", () => {
  it.each([
    // The row a page starts with; the pages pay the other edges themselves.
    ["src/components/PageHeader.tsx", "var(--sat)"],
    ["src/components/PageHeader.tsx", "var(--sar)"],
    ["src/components/PageHeader.tsx", "var(--sal)"],
    ["src/components/Rail.tsx", "var(--sat)"],
    ["src/components/Rail.tsx", "var(--sal)"],
    ["src/components/Rail.tsx", "var(--sab)"],
    // On a phone every toast comes from the top (RIC-686): under the page's header (or the status bar) and the terminal's
    // header, following the band the iOS keyboard leaves visible. The terminal publishes both.
    ["src/App.tsx", "calc(var(--band-top, 0px) + var(--top-bar, var(--sat)) + var(--terminal-header, 0px) + 0.75rem)"],
    ["src/App.tsx", 'position={toastsAtTop ? "top-center" : "bottom-right"}'],
    ["src/components/terminal/TerminalPage.tsx", '"--band-top"'],
    ["src/components/terminal/TerminalPage.tsx", "ref={publishTerminalHeader}"],
    ["src/components/workspace/Workspace.tsx", "var(--sab)"],
    ["src/components/workspace/ListHeader.tsx", "var(--sat)"],
    ["src/components/workspace/ListHeader.tsx", "var(--sar)"],
    ["src/components/workspace/ListHeader.tsx", "var(--sal)"],
    ["src/components/workspace/WorkList.tsx", "var(--sar)"],
    ["src/components/workspace/WorkList.tsx", "var(--sal)"],
    ["src/components/workspace/TicketPage.tsx", "var(--sat)"],
    ["src/components/workspace/TicketPage.tsx", "var(--sar)"],
    ["src/components/workspace/TicketPage.tsx", "var(--sab)"],
    ["src/components/workspace/TicketPage.tsx", "var(--sal)"],
    ["src/components/terminal/TerminalPage.tsx", "pt-[var(--sat)]"],
    ["src/components/terminal/AccessoryBar.tsx", "var(--sab)"],
    ["src/components/settings/SettingsPage.tsx", "var(--sab)"],
    ["src/components/git/GitGraphPage.tsx", "var(--sab)"],
    ["src/components/git/CommitSheet.tsx", "var(--sar)"],
    ["src/components/git/CommitSheet.tsx", "var(--sal)"],
    ["src/components/git/CommitSheet.tsx", "var(--sab)"],
    ["src/components/docs/DocsPage.tsx", "var(--sar)"],
    ["src/components/docs/DocsPage.tsx", "var(--sab)"],
    ["src/components/docs/DocsPage.tsx", "var(--sal)"],
    ["src/components/git/ChangesView.tsx", "var(--sab)"],
    ["src/components/terminal/NotesSheet.tsx", "var(--sat)"],
    ["src/components/terminal/NotesSheet.tsx", "var(--sar)"],
    ["src/components/terminal/NotesSheet.tsx", "var(--sab)"],
    ["src/components/docker/DockerPage.tsx", "var(--sar)"],
    ["src/components/docker/DockerPage.tsx", "var(--sab)"],
    ["src/components/docker/DockerPage.tsx", "var(--sal)"],
    ["src/components/schedules/SchedulesPage.tsx", "var(--sar)"],
    ["src/components/schedules/SchedulesPage.tsx", "var(--sab)"],
    ["src/components/schedules/SchedulesPage.tsx", "var(--sal)"],
  ])("%s spends %s", (file, token) => {
    expect(code(file)).toContain(token);
  });

  it.each([
    "src/components/settings/SettingsPage.tsx",
    "src/components/docker/DockerPage.tsx",
    "src/components/schedules/SchedulesPage.tsx",
    "src/components/git/GitGraphPage.tsx",
    "src/components/docs/DocsPage.tsx",
  ])("%s leaves the status bar to its header", (file) => {
    expect(code(file)).toContain("<PageHeader");
    expect(code(file)).not.toContain("var(--sat)");
  });

  // The rail and the work list are fixed columns on a desktop; what is open starts after both (`--dock-width`).
  it("the terminal and a ticket start after the docked columns, and no other page knows them", () => {
    expect(code("src/components/terminal/TerminalPage.tsx")).toContain("[var(--dock-width)]");
    expect(code("src/components/workspace/styles.ts")).toContain("[var(--dock-width)]");
    for (const page of ["git/GitGraphPage", "docs/DocsPage", "settings/SettingsPage", "docker/DockerPage", "schedules/SchedulesPage"]) {
      expect(code(`src/components/${page}.tsx`), page).not.toContain("--dock-width");
    }
  });

  it("the list is docked from the desktop's width only, and gives way to the iOS keyboard", () => {
    const css = read("src/index.css");
    expect(code("src/components/workspace/Workspace.tsx")).toContain("data-list-docked={wide && !listHidden");
    expect(css).toContain(":root:has([data-list-docked])");
    expect(css).toContain("[data-keyboard-up]");
  });

  // The "terminated" panel mounts no accessory bar, so on a touch screen nothing else
  // pays the home indicator there: the root must keep its bottom inset in that branch.
  it("the terminal root pays --sab whenever the accessory bar is not mounted", () => {
    expect(code("src/components/terminal/TerminalPage.tsx")).toMatch(
      /gone\s*\?\s*"pb-\[var\(--sab\)\]"\s*:\s*"pb-\[var\(--sab\)\] pointer-coarse:pb-0"/,
    );
  });
});
