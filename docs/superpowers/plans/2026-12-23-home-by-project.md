# Home by Project Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home shows one block per project (its active sessions, ended ones, tickets by status, backlog and actions), with every active session always in view in a fixed left column on the desktop.

**Architecture:** Web only. One pure function, `homeBlocks`, turns projects, tickets, sessions, peers and filters into the list of blocks; a second pure module holds what is folded. The components are glue over them. The left column and the terminal's sidebar share their grouped list. Each task leaves Home usable.

**Tech Stack:** React 19, react-router 8, TanStack Query, Tailwind 4 (container queries), shadcn/ui, lucide, vitest (node, no jsdom).

**Spec:** `docs/superpowers/specs/2026-12-23-home-by-project-design.md` (approved 2026-12-23). The spec wins where they differ.

## Global Constraints

- Desktop is the reference layout; the phone has everything too. The desktop starts at 1024px (`lg`).
- Order comes only from names, creation time and priority, never from a session's state.
- Amber (`attention`) only for `needs-input`; lime only for the human's action. No new colours or typefaces, no raw palette classes. Type is 12/14/16px.
- Nothing is revealed only on hover. Touch targets are 40px on `pointer-coarse`. Every surface touching an edge pays its safe-area inset.
- Nothing is measured in JavaScript: both layouts are rendered and CSS (container queries) picks one.
- A session's address always carries its host; a session's React key is `looseKey`.
- Pure logic in `apps/web/src/lib`, tested in node. Home's eager chunk carries no zod.
- Exact copy: "Active sessions", "Projects", "No sessions running.", "N ended", "N in the backlog", "Show N more", "Remove all", "No active tickets in <project>.", "Nothing matches these filters."
- Code, comments and copy in English. Work on a branch, never on `main`.
- Run from the repo root: `pnpm --filter @mojito/web test`, then `pnpm test && pnpm typecheck` before each commit.

## Review Focus

1. The same session id on two machines (`mj-mojito-git`): two lines in the project's block, each opening its own terminal (Task 1).
2. A session of a project not mapped here, or a ticket session whose ticket has no card: it still has a block, so it is never lost from the page (Task 1).
3. A url or favourite naming a project that has only sessions, or nothing at all: the first shows its block, the second "Nothing matches these filters." (Task 1).
4. Broken or blocked `localStorage`: nothing is folded and Home still renders (Task 2).
5. A new filter while a block is folded: a match is never left inside a fold (Task 2).

## File Structure

| File | Responsibility |
|---|---|
| `apps/web/src/lib/homeBlocks.ts` (new) | The blocks and their status columns |
| `apps/web/src/lib/homeFolds.ts` (new), `hooks/useFolds.ts` (new) | What is folded: the kept choice and the passing one |
| `apps/web/src/components/sidebar/SessionGroups.tsx` (new) | Sessions by project, then machine; shared by the sidebar and Home's column |
| `apps/web/src/components/home/SessionList.tsx`, `SessionRow.tsx` | The left column on the desktop, the first part on the phone |
| `apps/web/src/components/home/EndedList.tsx` (new; replaces `EndedSessions.tsx`) | One project's ended sessions, with its Remove all |
| `apps/web/src/components/home/Projects.tsx` (new; replaces `Tickets.tsx`) | Heading, filters, tasks, project line, blocks, errors |
| `apps/web/src/components/home/ProjectBlock.tsx`, `BlockHeading.tsx`, `BlockSessions.tsx`, `StatusCards.tsx` (new) | One block and its parts |
| `apps/web/src/components/home/TicketGroup.tsx`, `components/board/ProjectGroupHeading.tsx` | Deleted, once unused |

---

### Task 1: The blocks, as data

**Files:**
- Create: `apps/web/src/lib/homeBlocks.ts`
- Modify: `apps/web/src/lib/board.ts` (`filterBoard`, `capsTodo`), `apps/web/src/lib/filters.ts`
- Test: `apps/web/test/lib/homeBlocks.test.ts` (new), `apps/web/test/lib/board.test.ts` (`capsTodo`), `apps/web/test/lib/filters.test.ts`

**Interfaces:**
- Consumes: `groupBoard`, `filterBoard`, `byProjectName`, `DESK_ORDER`, `LIST_ORDER`, `BoardSession` (`lib/board`); `sessionGroups`, `MachineGroup` (`lib/homeSessions`); `BoardFilters` (`lib/filters`).
- Produces:

```ts
// lib/filters.ts
/** Whether anything but a project pick narrows the tickets. */
export function narrowsTickets(f: BoardFilters): boolean;

// lib/homeBlocks.ts
export interface StatusColumn { /** of DESK_ORDER, or "Other" */ status: string; tickets: TicketSummary[] }
export interface HomeBlock {
  /** null is General. */
  project: string | null;
  /** Mapped here: only then does it have project actions. */
  mapped: boolean;
  live: BoardSession[];
  /** Under their machine, as `sessionGroups` gives them. */
  ended: MachineGroup[];
  /** Empty when the project has no active ticket (after filters): the block is one line. */
  columns: StatusColumn[];
  /** Active tickets shown. */
  count: number;
  backlog: TicketSummary[];
  backlogOpen: boolean;
}
export function statusColumns(active: TicketSummary[], statusFilter: readonly string[]): StatusColumn[];
export function columnsAsList(columns: StatusColumn[]): StatusColumn[];
export function homeBlocks(input: {
  projects: ProjectRow[]; tickets: TicketSummary[];
  /** `liveEverywhere`'s and `endedLoose`'s, in their order. */
  live: BoardSession[]; ended: BoardSession[];
  filters: BoardFilters; self: string; peers: PeerSnapshot[];
}): HomeBlock[];
```

- [ ] **Step 1: Write the failing tests** in `homeBlocks.test.ts`, with the `project`, `ticket`, `session` and `peer` helpers copied from `homeSessions.test.ts` (give `ticket` a `statusName` parameter). `blocks(over)` calls `homeBlocks` with empty defaults, `NO_FILTERS` and `self: "box"`.

```ts
describe("homeBlocks", () => {
  const names = (list: HomeBlock[]) => list.map((b) => b.project);

  it("is one block per mapped project by name, session-only ones in their place, General last", () => {
    const list = blocks({
      projects: [project("Weflo"), project("Alpha")],
      live: [session("m", { project: "Mojito" }), session("g", { project: null })],
    });
    expect(names(list)).toEqual(["Alpha", "Mojito", "Weflo", null]);
    expect(list.map((b) => b.mapped)).toEqual([true, false, true, false]);
  });

  it("has no General block without a session of its own", () => {
    expect(names(blocks({ projects: [project("Alpha")] }))).toEqual(["Alpha"]);
  });

  it("gives a block its own sessions, live and ended, the ended ones by machine", () => {
    const mac = { ...session("mj-alpha-git", { state: "ended" }), host: "mac" };
    const [alpha] = blocks({
      projects: [project("Alpha")],
      live: [session("a"), session("b", { project: "Weflo" })],
      ended: [session("mj-alpha-git", { state: "ended" }), mac],
      peers: [peer("mac")],
    });
    expect(alpha!.live.map((s) => s.id)).toEqual(["a"]);
    expect(alpha!.ended.map((m) => [m.machine, m.sessions.length])).toEqual([["box", 1], ["mac", 1]]);
  });

  it("keeps the same live id on two machines as two sessions", () => {
    const [alpha] = blocks({
      projects: [project("Alpha")],
      live: [session("mj-alpha-git"), { ...session("mj-alpha-git"), host: "mac" }],
      peers: [peer("mac")],
    });
    expect(alpha!.live.map(looseKey)).toEqual(["/mj-alpha-git", "mac/mj-alpha-git"]);
  });

  it("gives a ticket's session of an unmapped project a block, its ticket no card", () => {
    const [gone] = blocks({
      tickets: [ticket("RIC-1", "Todo", "Gone")],
      live: [session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", project: "Gone" })],
    });
    expect(gone).toMatchObject({ project: "Gone", mapped: false, count: 0, columns: [] });
    expect(gone!.live).toHaveLength(1);
  });

  it("has no columns without an active ticket: one line, whatever is in its backlog", () => {
    const [alpha] = blocks({ projects: [project("Alpha")], tickets: [ticket("RIC-1", "Backlog")] });
    expect(alpha).toMatchObject({ columns: [], count: 0, backlogOpen: false });
    expect(alpha!.backlog).toHaveLength(1);
  });

  it("a project pick keeps that block alone, a session-only one too, and nothing for an unknown name", () => {
    const over = { projects: [project("Alpha")], live: [session("g", { project: null }), session("m", { project: "Mojito" })] };
    const picked = (name: string) => names(blocks({ ...over, filters: { ...NO_FILTERS, projects: [name] } }));
    expect(picked("Alpha")).toEqual(["Alpha"]);
    expect(picked("Mojito")).toEqual(["Mojito"]);
    expect(picked("Nowhere")).toEqual([]);
  });

  it("a filter on tickets drops the blocks with no match, and a block that stays keeps its sessions", () => {
    const list = blocks({
      projects: [project("Alpha"), project("Weflo")],
      tickets: [ticket("RIC-1", "Todo", "Alpha"), ticket("RIC-2", "Todo", "Weflo")],
      live: [session("a"), session("g", { project: null })],
      filters: { ...NO_FILTERS, q: "RIC-1" },
    });
    expect(names(list)).toEqual(["Alpha"]);
    expect(list[0]!.live).toHaveLength(1);
  });

  it("still has every block with its sessions when no ticket is known", () => {
    const [alpha] = blocks({ projects: [project("Alpha")], ended: [session("x", { state: "ended" })] });
    expect(alpha!.ended[0]!.sessions).toHaveLength(1);
  });
});

describe("statusColumns", () => {
  const ids = (cols: StatusColumn[]) => cols.map((c) => [c.status, c.tickets.map((t) => t.identifier)]);

  it("keeps the three columns, empty ones too, and Other only for a custom status", () => {
    expect(ids(statusColumns([ticket("RIC-1", "Todo")], []))).toEqual([["Todo", ["RIC-1"]], ["In Progress", []], ["In Review", []]]);
    expect(ids(statusColumns([ticket("RIC-4", "QA")], [])).at(-1)).toEqual(["Other", ["RIC-4"]]);
  });

  it("is empty with no active ticket, and keeps only the columns a status filter selects", () => {
    expect(statusColumns([], [])).toEqual([]);
    expect(ids(statusColumns([ticket("RIC-2", "In Review")], ["In Review", "Todo"]))).toEqual([["Todo", []], ["In Review", ["RIC-2"]]]);
  });

  it("reads as a list from what is closest to done, the empty ones left out", () => {
    const cols = statusColumns([ticket("RIC-1", "Todo"), ticket("RIC-4", "QA"), ticket("RIC-2", "In Review")], []);
    expect(ids(columnsAsList(cols))).toEqual([["In Review", ["RIC-2"]], ["Todo", ["RIC-1"]], ["Other", ["RIC-4"]]]);
  });
});
```

In `board.test.ts`, `capsTodo` with `projects: ["Alpha"]` becomes `false`, and add `expect(capsTodo({ ...NO_FILTERS, projects: ["Alpha", "Beta"] })).toBe(true)`. In `filters.test.ts`: `narrowsTickets` is false for `NO_FILTERS`, for a project pick and for `q: "  "`; true for each of a status, a priority, a label, `live` and `q: "x"`.

- [ ] **Step 2: Run them.** `pnpm --filter @mojito/web test` — Expected: FAIL, `homeBlocks` cannot be resolved.
- [ ] **Step 3: Implement.** `filterBoard` uses `narrowsTickets` in place of its local `narrowed`. `homeBlocks` runs `filterBoard(groupBoard(…), filters, live)`; its names are those sections plus, unless `narrowsTickets`, the projects of `live` and `ended` allowed by the project pick (General never is, with a pick). `capsTodo` also requires `f.projects.length !== 1`. `deskColumns` and `listColumns` stay until Task 5.
- [ ] **Step 4: Run** `pnpm test && pnpm typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): Home's projects as blocks of tickets and sessions`

---

### Task 2: What is folded

**Files:**
- Create: `apps/web/src/lib/homeFolds.ts`, `apps/web/src/hooks/useFolds.ts`
- Test: `apps/web/test/lib/homeFolds.test.ts` (new)

**Interfaces:**
- Consumes: `narrowsTickets`, `canonicalSearch`, `BoardFilters`.
- Produces:

```ts
// lib/homeFolds.ts
export const FOLDED_KEY = "mojito-home-folded";           // localStorage: JSON array of names, "" for General
export interface Folds {
  kept: ReadonlySet<string>;
  /** Folded while a filter holds every block open: lasts as long as that search. */
  passing: { search: string; folded: ReadonlySet<string> };
}
export function readFolds(store: Storage | null): Folds;
export function keepFolds(folds: Folds, store: Storage | null): void;
export function isFolded(folds: Folds, filters: BoardFilters, project: string | null): boolean;
export function toggleFold(folds: Folds, filters: BoardFilters, project: string | null): Folds;

// hooks/useFolds.ts
export function useFolds(filters: BoardFilters): { folded(project: string | null): boolean; toggle(project: string | null): void };
```

- [ ] **Step 1: Write the failing tests**

```ts
const alone = { ...NO_FILTERS, projects: ["Alpha"] };
const search = (q: string) => ({ ...NO_FILTERS, q });
/** A Storage of one key, enough for this module. */
const store = (value: string | null = null) => {
  let held = value;
  return { getItem: () => held, setItem: (_k: string, v: string) => void (held = v) } as unknown as Storage;
};

describe("folds", () => {
  it("keeps the human's choice per project, General too, across visits", () => {
    const s = store();
    keepFolds(toggleFold(toggleFold(readFolds(s), NO_FILTERS, "Alpha"), NO_FILTERS, null), s);
    const again = readFolds(s);
    expect([isFolded(again, NO_FILTERS, "Alpha"), isFolded(again, NO_FILTERS, null), isFolded(again, NO_FILTERS, "Weflo")]).toEqual([true, true, false]);
    expect(isFolded(toggleFold(again, NO_FILTERS, "Alpha"), NO_FILTERS, "Alpha")).toBe(false);
  });

  it("two projects picked are no reason to open one; one alone, or a filter on tickets, is", () => {
    const f = toggleFold(readFolds(store()), NO_FILTERS, "Alpha");
    expect(isFolded(f, { ...NO_FILTERS, projects: ["Alpha", "Weflo"] }, "Alpha")).toBe(true);
    expect(isFolded(f, alone, "Alpha")).toBe(false);
    for (const by of [search("x"), { ...NO_FILTERS, live: true }, { ...NO_FILTERS, statuses: ["Todo"] }]) {
      expect(isFolded(f, by, "Alpha")).toBe(false);
    }
  });

  it("a fold made while a filter holds it open lasts until the filters change, the kept choice untouched", () => {
    const f = toggleFold(readFolds(store()), search("x"), "Alpha");
    expect(isFolded(f, search("x"), "Alpha")).toBe(true);
    expect(isFolded(f, search("xy"), "Alpha")).toBe(false);
    expect(isFolded(f, NO_FILTERS, "Alpha")).toBe(false);
    expect(isFolded(toggleFold(f, search("x"), "Alpha"), search("x"), "Alpha")).toBe(false);
  });

  it("folds nothing when the stored value is broken, of another shape, or out of reach", () => {
    for (const value of ["{", '{"a":1}', "[1,2]"]) expect(readFolds(store(value)).kept.size).toBe(0);
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } } as unknown as Storage;
    expect(readFolds(blocked).kept.size).toBe(0);
    expect(readFolds(null).kept.size).toBe(0);
    expect(() => keepFolds(readFolds(null), blocked)).not.toThrow();
  });
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, `homeFolds` cannot be resolved.
- [ ] **Step 3: Implement both files.** `useFolds` reads in the `useState` initialiser (the first render is the final layout, as in `useSidebar`) and calls `keepFolds` on every toggle.
- [ ] **Step 4: Run** `pnpm test && pnpm typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): a project's fold on Home, kept in the browser`

---

### Task 3: Active sessions in the left column

**Files:**
- Create: `apps/web/src/components/sidebar/SessionGroups.tsx`
- Modify: `components/sidebar/SessionSidebar.tsx`, `components/home/SessionList.tsx`, `components/home/SessionRow.tsx`, `components/home/Home.tsx` (all under `apps/web/src`), `apps/web/src/index.css`
- Test: `apps/web/test/safeArea.test.ts`

**Interfaces:**
- Produces: `SessionGroups({ groups, row }: { groups: ReturnType<typeof sessionGroups>; row: (s: BoardSession) => ReactNode })`, the sections `SessionSidebar` renders today inside its `<nav>`, moved as they are; `SessionList({ sessions, tickets, self, peers, loading, error, onRetry })`, without the ended ones.

- [ ] **Step 1: Write the failing assertions** in `safeArea.test.ts`: `["src/components/home/SessionList.tsx", "var(--sal)"]` and `["src/components/home/SessionList.tsx", "var(--sab)"]` join the "spends" table; take `home/Home` out of the pages that must not know `--dock-width`, and add:

```ts
it("Home starts after its sessions column, which is docked from the desktop's width only", () => {
  expect(code("src/components/home/Home.tsx")).toContain("lg:pl-[calc(var(--dock-width)+");
  expect(code("src/components/home/SessionList.tsx")).toContain("lg:top-[var(--top-bar)]");
  expect(read("src/index.css")).toMatch(/@media \(min-width: 1024px\) \{\s*:root:has\(\[data-sidebar-docked\]\)/);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL on the new assertions.
- [ ] **Step 3: Implement.**
  - `index.css`: the `:root:has([data-sidebar-docked])` rule goes inside `@media (min-width: 1024px)`. The terminal docks only from there already; Home's element is always in the DOM.
  - `SessionList` is one element for both widths: `<section data-sidebar-docked>`, headed "Active sessions" and the count. Under `lg` it is in the flow (the groups in today's bordered card); from `lg` it is `fixed`, `lg:top-[var(--top-bar)] lg:bottom-0 lg:left-0 lg:w-72`, a hairline on its right, scrolling on its own, with no card around the groups. In both: the groups, or "Loading…", `LoadError`, or "No sessions running."; `offlineLine` at the foot.
  - `SessionRow` keeps only its stacked layout: remove every `@4xl/sessions:` variant and `WIDE_CHARS`. A name wraps from `lg` instead of being cut. `data-card-focus` stays.
  - `Home`'s `main` loses `@container` (it can become the containing block of a fixed child) and `max-w`, and pays `lg:pl-[calc(var(--dock-width)+max(1.5rem,var(--sal)))]`; banners and tickets take `mx-auto w-full max-w-[120rem]`. DOM order: banners, `SessionList`, tickets. `Tickets` gets a `@container` wrapper of its own so its `@5xl` still works.
  - `EndedSessions` is rendered by `Home` under `Tickets` for now, so nothing is out of reach.
- [ ] **Step 4: Run** `pnpm test && pnpm typecheck` — Expected: PASS, `topBar.test.ts` included.
- [ ] **Step 5: Commit** `feat(web): every active session in a fixed column on Home`

---

### Task 4: A project's ended sessions

**Files:**
- Create: `apps/web/src/components/home/EndedList.tsx`
- Modify: `apps/web/src/components/home/EndedSessions.tsx`
- Test: none new. `removeAllLabel` (one machine, several) is covered in `test/lib/endedSessions.test.ts`; the rest is markup, seen in Task 6

**Interfaces:**
- Produces: `EndedList({ project, machines }: { project: string | null; machines: MachineGroup[] })`: the rows of one project, no toggle and no project heading, with "Remove all" at its foot.

- [ ] **Step 1: Implement.** Move `EndedRow`, `EndedMachine`, the `removeAll` mutation and its two taps (4 s) into `EndedList`, unchanged but for three things: Remove all acts on `machines.flatMap((m) => m.sessions)`; Resume and Remove are always icon buttons (`size="icon-sm"`, their `aria-label` is the tooltip), since the list also lives in a 15rem column; the row's name and time wrap. Each machine keeps `TODO_CAP` rows and "Show N more". `EndedSessions` renders an `EndedList` under each project's heading and loses its own Remove all.
- [ ] **Step 2: Run** `pnpm test && pnpm typecheck` — Expected: PASS.
- [ ] **Step 3: Commit** `feat(web): Remove all acts on one project's ended sessions`

---

### Task 5: The project blocks

**Files:**
- Create under `apps/web/src/components/home/`: `Projects.tsx`, `ProjectBlock.tsx`, `BlockHeading.tsx`, `BlockSessions.tsx`, `StatusCards.tsx`
- Modify: `Home.tsx`, `ProjectLine.tsx` (no `onRun`, no actions), `ProjectActions.tsx` (`ProjectActions` no longer exported), `components/board/FilterBar.tsx` (its comment), `lib/board.ts`
- Delete: `Tickets.tsx`, `TicketGroup.tsx`, `EndedSessions.tsx`, `components/board/ProjectGroupHeading.tsx`; in `lib/board.ts` `deskColumns`, `listColumns`, `DeskColumn`, `DeskGroup` and their tests
- Test: `apps/web/test/homePage.test.ts` (new, over the source, as `topBar.test.ts`)

**Interfaces:**
- Consumes: `homeBlocks`, `HomeBlock`, `StatusColumn`, `columnsAsList` (Task 1); `useFolds` (Task 2); `EndedList` (Task 4); `HeadingActions`, `BoardTicketCard`, `ShowMore`, `StatusBadge`, `StateBadge`, `CAPPED_COLUMNS`, `capsTodo`, `pickProject`.
- Produces:

```ts
Projects(props: { projects; tickets; tasks; sessions; live: BoardSession[]; ended: BoardSession[]; self: string; peers: PeerSnapshot[];
  loading: boolean; projectsError: unknown; ticketsError: unknown; onRetry; filters; setFilters; selectedTicket?; onOpenTicket; onDoneTicket })
ProjectBlock({ block, alone, capped, narrowed, folded, title, machines, onToggleFold, onPick, onRun, card }: { block: HomeBlock; alone: boolean;
  capped: boolean; narrowed: boolean; folded: boolean; /** `ticketTitle`, bound */ title(s: BoardSession): string; /** there are peers */ machines: boolean; onToggleFold(): void; onPick(): void; onRun(project: string, command: Command): void;
  card(showStatus: boolean): (t: TicketSummary) => ReactNode })
BlockSessions({ sessions, title, machines }: { sessions: BoardSession[]; title(s: BoardSession): string; machines: boolean })
StatusCards({ column, capped, card }: { column: StatusColumn; capped: boolean; card: (t: TicketSummary) => ReactNode })
```

- [ ] **Step 1: Write the failing test**, with the `code` helper of `topBar.test.ts`:

```ts
it("a block's heading stays under the top bar, on the page's own ground", () => {
  expect(code("src/components/home/BlockHeading.tsx")).toMatch(/sticky top-\[var\(--top-bar\)\][^"]*bg-background/);
});
it("j and k skip the sessions inside the blocks: the left column has them", () => {
  expect(code("src/components/home/BlockSessions.tsx")).not.toContain("data-card-focus");
  expect(code("src/components/home/SessionRow.tsx")).toContain("data-card-focus");
});
it("a project's actions are on its heading only", () => {
  expect(code("src/components/home/BlockHeading.tsx")).toContain("<HeadingActions");
  expect(code("src/components/home/ProjectLine.tsx")).not.toContain("ProjectActions");
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, the files do not exist.
- [ ] **Step 3: `BlockHeading`.** Sticky, a hairline above. Left to right:
  - the fold (chevron, `aria-expanded`, `aria-label` "Fold <name>" / "Unfold <name>"), only if the block has columns or live sessions;
  - an `h3` with the name as a button (`aria-pressed={alone}`, title "Show only <name>" / "Show every project"), calling `onPick`; plain text for General; it wraps, never cut;
  - `count`, when over 0; folded, also "N active sessions" (singular for 1) and an amber dot (`role="img"`, label "Needs you") if one is `needs-input`;
  - with no columns, the "N ended" and "N in the backlog" toggles, on a line of their own where there is no room;
  - at the right edge `HeadingActions` if `mapped`, a "New session" icon button for General (`newSession(null)`), nothing otherwise.
- [ ] **Step 4: `BlockSessions` and `StatusCards`.** A session is one link to `sessionHref`: dot, name (a ticket's id in mono, then its title if known, two lines at most), `StateBadge` when `!dotSaysState`, and the machine in small muted text when `machines`. `StatusCards` is today's status section: `StatusBadge` and count over a hairline, the cards, `TODO_CAP` and `ShowMore` when `capped` and the status is in `CAPPED_COLUMNS`; an empty column is its heading alone. "Other" cards show their status.
- [ ] **Step 5: `ProjectBlock`.** The section is a `@container/block`; folded, it is its heading. The open state of ended and backlog is the block's own (`aria-expanded`); the backlog follows `block.backlogOpen` whenever that changes, as `Tickets` does today with a key. Layouts, by CSS alone:

| Width | Placement |
|---|---|
| `@[60rem]/block` | Grid `15rem minmax(0,1fr)`: first cell sessions, then ended; second cell the status columns |
| `@3xl/block` to 60rem | Sessions, ended, then the status columns, stacked |
| under `@3xl/block` | Sessions, `columnsAsList`, backlog, then ended (`order-last`) |

  DOM order is sessions, ended, tickets, backlog: the keyboard's order on the desktop. Status columns are a grid of `repeat(<n>, minmax(0,1fr))`, 1rem apart, `items-start`; the backlog spans the foot, its cards in today's auto-fill grid. With no columns, what the heading's toggles open sits under it, ended rows at most `max-w-2xl`. `alone`, not `narrowed` and with no columns: "No active tickets in <project>."
- [ ] **Step 6: `Projects`.** Heading "Projects" with `FilterBar`, `TaskStrip`, then:
  - `projectsError` → `LoadError` in the blocks' place; loading → "Loading…";
  - `ticketsError` → `LoadError what="The tickets"` over the blocks, which still render;
  - no mapped project → today's "No projects yet" line, over any session-only block;
  - `ProjectLine`, then the blocks 2rem apart; none while a filter is on → "Nothing matches these filters." and Clear filters.

  It holds `useFolds(filters)` and the open run sheet (a poll must not close it). `alone` is `filters.projects.length === 1`.
- [ ] **Step 7: `Home`.** `ended` is computed once the projects have answered and the tickets have answered **or failed** (then `endedLoose` gets `[]` and lists all). The failed query goes to its own prop. `EndedSessions` leaves; delete the files and functions listed above.
- [ ] **Step 8: Run** `pnpm test && pnpm typecheck && pnpm build` — Expected: PASS, and `rtk bypass grep -rn "deskColumns\|ProjectGroupHeading\|EndedSessions\|TicketGroup" apps/web/src apps/web/test` prints nothing.
- [ ] **Step 9: Commit** `feat(web): Home by project, tickets and sessions together`

---

### Task 6: See it in a browser

No live agent and no real ticket is touched: Vite runs against a fixture server.

- [ ] **Step 1:** In the session's scratchpad (never in the repo), write a small Node server on a free port answering `/api/health`, `/api/sessions`, `/api/projects`, `/api/tickets`, `/api/tasks`, `/api/peers`, `/api/settings` and `/api/commands` with fixture JSON shaped by `packages/shared/src/types.ts`, 404 for the rest, any token accepted. Fixtures chosen by an environment variable: `full` (7 projects, one with 14 Todo, 2 In Review and 34 ended sessions, one with a 60-character name, one with a custom status, a session needing input, an online and an offline peer, a session in General), `empty` (no session), `no-tickets` (`/api/tickets` answers 500).
- [ ] **Step 2:** `MOJITO_DEV_PORT=<port> pnpm --filter @mojito/web dev`, then open `http://localhost:5173/?token=x` with the browser tools. If the Chrome extension is not connected, ask the user to connect it: do not report this task as done without seeing the page.
- [ ] **Step 3:** With `full`, at 1920, 1440, 1280, 1024 and 375px, in both themes, check: the left column stays while the page scrolls and opening a session keeps it in place; a heading stays under the top bar for the length of its block; columns line up between projects; nothing overlaps and no name is cut; at 375px every action is in "…" and the bottom bar covers nothing.
- [ ] **Step 4:** Check the behaviour: fold the block with the session needing input (dot and counts on the heading), reload (still folded), search for one of its tickets (open), clear (folded again); a project's name shows it alone with no cap, and again shows all; `j`/`k` go through the left column, then the cards; the ticket inspector opens beside the page; New ticket's dialog centres beside the column.
- [ ] **Step 5:** With `empty` and `no-tickets`, check the column's "No sessions running." and the error over blocks that keep their sessions.
- [ ] **Step 6:** Fix what is wrong, adding a test where the cause is in `lib`. Stop both servers. Commit `fix(web): …` per fix, if any.

---

### Task 7: The docs

**Files:** Modify `CLAUDE.md`, `DESIGN.md`.

- [ ] **Step 1: `CLAUDE.md`.** In the intro, "phone-first" becomes "desktop first, phone complete". Rewrite the **Home**, **The project line** and **A project's actions** entries, and correct the ones that now read wrong: Session sidebar ("only on the terminal page"), Ticket filters ("Filters act on tickets only"), Resume ("Home's ended row"), Keyboard, "Desktop first, phone complete". Say why as that file does: the left column shares the sidebar's place; a block's sessions repeat the column on purpose; Remove all is per project; folds are kept per browser and a filter only suspends them; `@container` must not wrap the fixed column.
- [ ] **Step 2: `DESIGN.md`.** Update Overview ("Home reads in one order"), Layout, Session row, Project name, Project line and Session sidebar to the new Home; add the project block and its sticky heading.
- [ ] **Step 3:** `rtk bypass grep -n "phone-first\|ended sessions\"\|EndedSessions\|TicketGroup\|deskColumns\|listColumns" CLAUDE.md DESIGN.md` — Expected: nothing.
- [ ] **Step 4: Commit** `docs: Home by project`
