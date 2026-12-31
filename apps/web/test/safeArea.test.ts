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
    // The bar every page starts with (the terminal from `lg`); the pages pay the other edges themselves.
    ["src/components/TopBar.tsx", "var(--sat)"],
    ["src/components/TopBar.tsx", "var(--sar)"],
    ["src/components/TopBar.tsx", "var(--sal)"],
    // The toasts at the top (the attachment preview) start under the top bar (or the status bar) and the header, and
    // follow the band the iOS keyboard leaves visible, which the terminal publishes.
    ["src/App.tsx", "calc(var(--band-top, 0px) + var(--top-bar, var(--sat)) + 4rem)"],
    ["src/components/terminal/TerminalPage.tsx", '"--band-top"'],
    // Those at the bottom start above the page's bottom actions (or the home indicator) and claude's input
    // box, over the keyboard: sonner's own 16px put them on the buttons (RIC-686).
    ["src/App.tsx", "var(--band-bottom, 0px) + var(--foot, var(--sab)) + var(--claude-input, 0px)"],
    ["src/components/terminal/TerminalPage.tsx", '"--band-bottom"'],
    ["src/components/terminal/TerminalPage.tsx", "ref={publishFoot}"],
    ["src/components/terminal/TerminalView.tsx", '"--claude-input"'],
    ["src/components/home/PhoneActions.tsx", "ref={publishFoot}"],
    ["src/components/home/PhoneActions.tsx", "var(--sab)"],
    ["src/components/home/Home.tsx", "var(--sab)"],
    ["src/components/home/Home.tsx", "var(--sar)"],
    ["src/components/home/Home.tsx", "var(--sal)"],
    ["src/components/terminal/TerminalPage.tsx", "pt-[var(--top-bar,var(--sat))]"],
    ["src/components/terminal/AccessoryBar.tsx", "var(--sab)"],
    ["src/components/settings/SettingsPage.tsx", "var(--sab)"],
    ["src/components/sidebar/SessionSidebar.tsx", "var(--sal)"],
    ["src/components/sidebar/SessionSidebar.tsx", "var(--sab)"],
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
    "src/components/home/Home.tsx",
    "src/components/settings/SettingsPage.tsx",
    "src/components/docker/DockerPage.tsx",
    "src/components/schedules/SchedulesPage.tsx",
    "src/components/git/GitGraphPage.tsx",
    "src/components/docs/DocsPage.tsx",
  ])("%s leaves the status bar to the top bar", (file) => {
    expect(code(file)).toContain("<TopBar");
    expect(code(file)).not.toContain("var(--sat)");
  });

  // The terminal's docked sidebar is a fixed column: it touches the left and bottom edges
  // itself, and the terminal starts after it (`--dock-width`).
  const docked = code("src/components/sidebar/SessionSidebar.tsx").match(/data-sidebar-docked[^>]*className="([^"]*)"/)?.[1];
  it.each(["var(--sal)", "var(--sab)"])("the docked sidebar spends %s", (token) => {
    expect(docked).toContain(`[${token}]`);
  });

  it("the docked sidebar starts under the top bar, which pays the status bar", () => {
    expect(docked).toContain("top-[var(--top-bar)]");
    expect(docked).not.toContain("--sat");
  });

  it("the terminal starts after the docked sidebar, and only Home knows it too", () => {
    expect(code("src/components/terminal/TerminalPage.tsx")).toContain("[var(--dock-width)]");
    for (const page of ["git/GitGraphPage", "docs/DocsPage", "settings/SettingsPage", "docker/DockerPage", "schedules/SchedulesPage"]) {
      expect(code(`src/components/${page}.tsx`), page).not.toContain("--dock-width");
    }
  });

  it("Home starts after its sessions column, which is docked from the desktop's width only", () => {
    expect(code("src/components/home/Home.tsx")).toContain("lg:pl-[calc(var(--dock-width)+");
    expect(docked).toMatch(/lg:fixed lg:top-\[var\(--top-bar\)\]/);
    expect(read("src/index.css")).toMatch(/@media \(min-width: 1024px\) \{\s*:root:has\(\[data-sidebar-docked\]\)/);
  });

  // The "terminated" panel mounts no accessory bar, so on a touch screen nothing else
  // pays the home indicator there: the root must keep its bottom inset in that branch.
  it("the terminal root pays --sab whenever the accessory bar is not mounted", () => {
    expect(code("src/components/terminal/TerminalPage.tsx")).toMatch(
      /gone\s*\?\s*"pb-\[var\(--sab\)\]"\s*:\s*"pb-\[var\(--sab\)\] pointer-coarse:pb-0"/,
    );
  });
});
