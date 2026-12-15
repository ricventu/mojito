# Terminal Top Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From 1024px up, the terminal page starts with the same `TopBar` as every other page, and nothing is offered twice.

**Architecture:** `TopBar` gains two optional props for the terminal: where Home goes, and the session its waiting pill leaves out. `TerminalPage` renders it above its fixed root. The root and the sidebar start at `--top-bar`, the height `TopBar` already publishes in a layout effect; `TerminalView` builds xterm one macrotask later, so the first fit is already the final one.

**Tech Stack:** React 19, Tailwind 4, react-router 8, vitest in node (no jsdom: components are checked by tests over their source and in a browser).

**Spec:** `docs/superpowers/specs/2026-12-15-terminal-top-bar-design.md`

## Global Constraints

- The threshold is the sidebar's: `useSidebar().wide` (`min-width: 1024px`, Tailwind `lg`).
- Below 1024px the terminal page is unchanged. The bar on the other pages is unchanged.
- The bar never shows while the iOS keyboard is up (`band.open`).
- Everything in English. Tailwind utilities and the existing shadcn components only.
- Work on a branch (`terminal-top-bar`), not on `main`. The spec and this plan go in its first commit.

## Review Focus

1. The session on screen is the only one waiting: no pill, not a link to the same page. (Task 1)
2. A wide touch screen opens its keyboard: bar, header and sidebar go together and the root falls back to the plain top inset. (Task 2)
3. An image attached at 1024px or wider: its preview toast sits under the terminal header, not over it. (Task 2)
4. The sidebar is hidden, then the page reloaded: the bar shows, "Sessions" is in the header, no second New ticket. (Task 2, browser)
5. Home from the bar after filtering tickets: the filters are still there. (Task 1 and Task 2, browser)

---

### Task 1: The top bar can stand over a session

**Files:**
- Modify: `apps/web/src/components/TopBar.tsx`, `apps/web/src/components/WaitingPill.tsx`
- Test: `apps/web/test/topBar.test.ts` (create; source assertions, with the same comment-stripping `code()` helper as `test/safeArea.test.ts`)

**Interfaces:**
- Consumes: `othersWaiting(waiting, current)` from `lib/peers.ts` (already tested in `test/lib/peers.test.ts`); `CurrentSession` (`{ host: string | null; id: string }`) from `lib/sidebar.ts`.
- Produces: `TopBar` props `homeHref?: string` (default `"/"`) and `session?: CurrentSession`; `WaitingPill` prop `except?: CurrentSession`.

- [ ] **Step 1: Write the failing test**

```ts
describe("the top bar over a session", () => {
  it("leaves the session on screen out of the waiting pill", () => {
    expect(code("src/components/WaitingPill.tsx")).toContain("othersWaiting(");
    expect(code("src/components/TopBar.tsx")).toContain("<WaitingPill except={session} />");
  });

  it("sends Home where the page says", () => {
    expect(code("src/components/TopBar.tsx")).toMatch(/page\.id === "home" \? homeHref : page\.href/);
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm --filter @mojito/web exec vitest run test/topBar.test.ts`
Expected: 2 failed.

- [ ] **Step 3: Implement the props**

`WaitingPill`: with `except`, the list is `othersWaiting(all, except)`, for the count and the target alike, and its `Link` gets `replace` (as a sidebar pick: Back is where one came from). Without it, as today.
`TopBar`: pass `session` to the pill; the `nav` Home link uses `homeHref`. `PagesMenu` is untouched: at 1024px the names always fit (`@4xl/bar` is 896px). Update the component's comment ("every page but the terminal").

- [ ] **Step 4: Run the test and the type check**

Run: `pnpm --filter @mojito/web exec vitest run test/topBar.test.ts && pnpm --filter @mojito/web typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit** — `feat(web): the top bar can stand over a session`

### Task 2: The terminal page starts with it

**Files:**
- Modify: `apps/web/src/components/terminal/TerminalPage.tsx`, `apps/web/src/components/sidebar/SessionSidebar.tsx`, `apps/web/src/App.tsx` (`TOAST_OFFSET`), `CLAUDE.md`
- Test: `apps/web/test/safeArea.test.ts`, `apps/web/test/topBar.test.ts`

**Interfaces:**
- Consumes: `TopBar`'s `homeHref` and `session` from Task 1; `boardHref()` from `lib/boardReturn.ts`.
- Produces: `SessionSidebar` props are `{ current, onHide }` (`project` goes with its foot).

- [ ] **Step 1: Write the failing tests**

In `test/topBar.test.ts`:

```ts
it("the terminal shows it from the sidebar's width, never with the keyboard up", () => {
  const page = code("src/components/terminal/TerminalPage.tsx");
  expect(page).toContain("const topBar = sidebar.wide && !band.open;");
  expect(page).toContain("const docked = topBar && sidebar.visible;");
  expect(page).toMatch(/\{topBar && \(?\s*<TopBar/);
});

it("New ticket and New session are the bar's, not the sidebar's", () => {
  expect(code("src/components/sidebar/SessionSidebar.tsx")).not.toMatch(/useNewTicket|useNewSession/);
});
```

In `test/safeArea.test.ts`:
- `App.tsx` row: `"calc(var(--band-top, 0px) + var(--top-bar, var(--sat)) + 4rem)"`.
- `TerminalPage.tsx` row for the top: `"pt-[var(--top-bar,var(--sat))]"` in place of `"var(--sat)"`.
- Remove the `SessionSidebar.tsx` / `var(--sat)` row; the docked-sidebar `it.each` keeps `--sal` and `--sab`, and a new `it` expects the `<aside>` class to contain `top-[var(--top-bar)]` and not `--sat`.
- Correct the two comments that say the terminal has no bar and that the sidebar touches the top edge.

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm --filter @mojito/web exec vitest run test/topBar.test.ts test/safeArea.test.ts`
Expected: the new and changed assertions fail, the rest pass.

- [ ] **Step 3: Place the bar in `TerminalPage`**

- `topBar` and `docked` as in the test. First child of the fragment, before the sidebar: `<TopBar homeHref={boardHref()} session={{ host: hostName, id }} project={docsProject} host={hostName} />`, no `current`.
- Root: `pt-[var(--top-bar,var(--sat))]` in place of `pt-[var(--sat)]`. It stays `fixed top-0` with `band.rootStyle`, whose height is the whole visible band: the bar's height is paid as padding, never subtracted from the height.

- [ ] **Step 4: Remove what the bar now offers**

- Header: the Home button only when `!sidebar.wide`, its dot on `elsewhere > 0` alone; delete the `sidebar.wide && !sidebar.visible` block with New ticket and New session. "Sessions" and the `lg:hidden` More menu stay.
- `SessionSidebar`: delete the foot and the `project` prop; `<aside>` is `top-[var(--top-bar)] bottom-0` in place of `inset-y-0`, without `pt-[var(--sat)]`.

- [ ] **Step 5: Toast offset**

`TOAST_OFFSET.top` as in the test; its comment says it starts under the bar, where there is one, and the terminal's header.

- [ ] **Step 6: Run everything**

Run: `pnpm test && pnpm typecheck && pnpm build`
Expected: all pass. If only the server's tmux integration test fails, re-run it alone before believing it.

- [ ] **Step 7: Check in a browser**

`pnpm dev`, then one new shell session started from the dev client. Open no other session: the dev server adopts the machine's live `mj-*` sessions, and attaching to one resizes it. `exit` that shell when done.
- 1440px: the bar is as on Services; sidebar and header start right under it; the last terminal row is whole. In the socket's frames, one resize value on load.
- Hide the sidebar and reload: "Sessions" in the header, one New ticket on the screen, the bar unmoved.
- Filter the tickets on Home, open the session, Home in the bar: the filters are there.
- Paste an image: the preview is under the header.
- 1023px and 390px: as before the change, with Home and More in the header, no bar.

- [ ] **Step 8: Update `CLAUDE.md`**

The top bar starts every page, the terminal from 1024px only, where Home keeps the filters and the pill leaves out the session on screen; the sidebar has no foot and starts at `--top-bar`; hidden, the header gains Sessions alone; the Home button and its amber dot are below 1024px only; the Terminal bullet's "with no top bar" goes.

- [ ] **Step 9: Commit** — `feat(web): the top bar on the terminal page too`
