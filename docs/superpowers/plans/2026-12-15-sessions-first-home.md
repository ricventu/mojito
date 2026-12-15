# Sessions-first Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Opening Mojito shows what each session is doing and which one waits for the human, then the active tickets, with every page and action in one named place.

**Architecture:** The server keeps the end of Claude's closing message (Stop hook) on the session row, so it reaches every client and peer inside `SessionMeta`. The web gets one look-up for state words, a Home made of a session list and a tickets section, one top bar shared by the pages, and a sidebar owned by the terminal page alone. Seven small steps, each leaving the app usable, then a check in the browser.

**Tech Stack:** Node 22, Hono, better-sqlite3, React 19, react-router, TanStack Query, Tailwind 4, shadcn/ui, vitest (node, no jsdom).

**Spec:** `docs/superpowers/specs/2026-12-15-sessions-first-home-design.md`. Layout reference: `home-v1.html` (Rows) and `terminal-v1.html` (By project) under `.superpowers/brainstorm/56878-1797325252/content/`. The spec wins where they differ.

## Global Constraints

- Session order is newest `createdAt` first, across machines. Never order or group by state.
- Amber (`attention`) only for `needs-input`. Lime only for the human's action. No new colours; `--group`/`--group-fill` go.
- State words: Working, Your turn, Needs you, Starting, Shell; ended ones as today.
- Copy: "New ticket", "New session", "Home", "this machine", "N ended sessions", "N with nothing open", "N in the backlog", "No sessions running."
- Nothing is revealed only on hover. Touch targets are 40px on `pointer-coarse`. Text keeps 4.5:1 in both themes. Type is 12/14/16px.
- Every surface touching an edge pays its safe-area inset. Keep `cn`, shadcn components and Tailwind utilities; no raw palette classes.
- Pure logic lives in `apps/web/src/lib` with node tests; components are glue. Home's eager chunk carries no zod.
- All code, comments and copy in English.
- Run from the repo root: `pnpm test`, `pnpm typecheck`. Work on a branch, never on `main`.

## Review Focus

1. A closing message whose last sentence is longer than the row, or that is only a code block: the row still shows its end, never nothing or the middle (Tasks 1, 4).
2. `/resume` or `/clear` moving a live session to another conversation: the old message must not stay beside it (Task 1).
3. The same session id on two machines (`mj-mojito-git`): two rows, each opening its own terminal (Task 4).
4. A url or favourite naming a project that has nothing open, or is no longer mapped: the line shows it lit, so it can be cleared (Task 5).
5. A peer on an older build sends no `lastMessage`: its row has no message line and nothing breaks (Task 4).

## File Structure

| File | Responsibility |
|---|---|
| `apps/server/src/sessions/closingText.ts` (new) | Markdown message to its plain-text end |
| `apps/server/src/db/migrations/010_session_last_message.ts` (new) | The column |
| `apps/web/src/lib/sessionState.ts` (new; replaces `sessionDot.ts`) | The one look-up of state words and colours |
| `apps/web/src/lib/homeSessions.ts` (new) | Live sessions everywhere, what a row says |
| `apps/web/src/lib/projectLine.ts` (new) | The names line over the tickets |
| `apps/web/src/components/home/` (new) | `Home`, `SessionList`, `SessionRow`, `EndedSessions`, `Tickets`, `TicketGroup`, `ProjectLine`, `CommandsMenu` |
| `apps/web/src/components/TopBar.tsx`, `WaitingPill.tsx`, `PagesMenu.tsx` (new) | The shared bar, the amber pill, the phone's Menu |
| `apps/web/src/components/sidebar/SessionSidebar.tsx`, `hooks/useSidebar.ts` | Reduced to the terminal page's column, shown or hidden |

---

### Task 1: Keep the end of Claude's closing message

**Files:**
- Create: `apps/server/src/sessions/closingText.ts`, `apps/server/src/db/migrations/010_session_last_message.ts`
- Modify: `packages/shared/src/types.ts` (`SessionMeta`), `apps/server/src/db/migrations/index.ts`, `apps/server/src/db/sessions.ts`, `apps/server/src/sessions/hookMap.ts` (`HookPayload`, `hookPayload`), `apps/server/src/sessions/hooks.ts` (`handleHook`), the new-row literals (`lastMessage: null`): three in `launch.ts`, one in `reconcile.ts`. Not `resumeSession`'s: it spreads the old row and keeps its message
- Test: `apps/server/test/sessions/closingText.test.ts` (new), `apps/server/test/sessions/hooks.test.ts`, `apps/server/test/sessions/launch.test.ts`, `apps/server/test/db/db.test.ts`

**Interfaces:**
- Produces: `SessionMeta.lastMessage?: string | null` (optional: older peers send none); `closingText(markdown: string): string | null`; `CLOSING_MAX = 300`; `HookPayload.lastMessage?: string`.

- [ ] **Step 1: Write the failing `closingText` tests**

```ts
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
```

- [ ] **Step 2: Run them.** `pnpm --filter @mojito/server exec vitest run test/sessions/closingText.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `closingText`.** Regex reduction, no dependency: fences, headings, bullets, quotes, bold/italic asterisks, `__x__`, inline code, links to their text, images to their alt, table pipes to spaces. Collapse whitespace, then take the last `CLOSING_MAX` characters from the first word boundary (none: a hard cut), with a leading `…`.
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Write the failing hook, launch and db tests**

```ts
// hooks.test.ts
it("keeps the end of claude's closing message and tells the clients", () => {
  const { sessions, events, deps } = setup(meta());
  handleHook("mj-RIC-1", "Stop", deps, { last_assistant_message: "Done.\n\nWhich one do you want?" });
  expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "idle", lastMessage: "Done. Which one do you want?" });
  expect(events).toHaveLength(1);
});
it("keeps it while the next turn works, and when a Stop carries none", () => {
  const { sessions, deps } = setup(meta({ lastMessage: "Ready?" }));
  handleHook("mj-RIC-1", "UserPromptSubmit", deps);
  handleHook("mj-RIC-1", "Stop", deps, {});
  expect(sessions.get("mj-RIC-1")?.lastMessage).toBe("Ready?");
});
it("records it from a Stop that leaves a background agent at work", () => {
  const { sessions, events, deps } = setup(meta());
  const background_tasks = [{ id: "a1", type: "subagent", status: "running" }];
  handleHook("mj-RIC-1", "Stop", deps, { background_tasks, last_assistant_message: "Checking." });
  expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "running", lastMessage: "Checking." });
  expect(events).toHaveLength(1);
});
it.each([
  ["a /clear", { source: "clear", session_id: "b" }, null],
  ["a /resume of another conversation", { source: "resume", session_id: "b" }, null],
  ["its own conversation resumed", { source: "resume", session_id: "a" }, "Ready?"],
])("after %s", (_label, body, expected) => {
  const { sessions, deps } = setup(meta({ claudeSessionId: "a", lastMessage: "Ready?" }));
  handleHook("mj-RIC-1", "SessionStart", deps, body);
  expect(sessions.get("mj-RIC-1")?.lastMessage).toBe(expected);
});
it("a Resume keeps it even if claude comes back under a new id", () => {
  const { sessions, deps } = setup(meta({ state: "starting", claudeSessionId: "a", lastMessage: "Ready?" }));
  handleHook("mj-RIC-1", "SessionStart", deps, { source: "resume", session_id: "b" });
  expect(sessions.get("mj-RIC-1")?.lastMessage).toBe("Ready?");
});
```

In `launch.test.ts`: a ticket relaunched over an ended row with `lastMessage: "old"` has `lastMessage: null`; `resumeSession` of the same row keeps `"old"`. In `db.test.ts`: `lastMessage` survives insert, patch and read.

- [ ] **Step 6: Run the server tests.** `pnpm --filter @mojito/server test`. Expected: the new ones FAIL.
- [ ] **Step 7: Implement.** Migration `ALTER TABLE sessions ADD COLUMN last_message TEXT;`. `SessionsRepo` reads, inserts and patches it. `handleHook` patches `lastMessage` when the payload carries one, clears it on a SessionStart `clear`, and on a `resume` whose id differs from a recorded one while the row is not `starting`; a change counts in `changed`. The `/resume` case is not in the spec: the kept message would belong to another conversation.
- [ ] **Step 8: Run `pnpm test && pnpm typecheck`.** Add `lastMessage: null` to the test factories whose `toEqual` now sees the column. Expected: PASS.
- [ ] **Step 9: Commit.** `feat(server): keep the end of claude's closing message`

---

### Task 2: A question's own text as the alert

**Files:**
- Modify: `apps/server/src/sessions/hookMap.ts`, `apps/server/src/sessions/hooks.ts`
- Test: `apps/server/test/sessions/hooks.test.ts`

**Interfaces:**
- Produces: `HookPayload.question?: string`; `mapHook(event, current, payload?, currentAlert: string | null = null): HookOutcome`.

- [ ] **Step 1: Capture a real run.** In a scratch folder outside the repo, start an interactive claude in a tmux session of its own (`scratch-question`, never an `mj-` name) with a settings file whose PreToolUse (matcher `AskUserQuestion`), PermissionRequest, Notification and PostToolUse hooks each append their body to a file. Ask it to call AskUserQuestion, wait 70 s, answer. Note the order of events and the path of the question's text (expected `tool_input.questions[0].question`). Close that tmux session.
- [ ] **Step 2: Write the failing tests**, with the captured shape

```ts
const ask = { tool_name: "AskUserQuestion", tool_input: { questions: [{ question: "Which  database?" }] } };
it("shows the question claude asks", () => {
  const { sessions, deps } = setup(meta());
  handleHook("mj-RIC-1", "PreToolUse", deps, ask);
  expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "needs-input", alert: "Which database?" });
});
it.each(["PermissionRequest", "Notification"])("a %s after it does not replace the question", (event) => {
  const { sessions, deps } = setup(meta());
  handleHook("mj-RIC-1", "PreToolUse", deps, ask);
  handleHook("mj-RIC-1", event, deps, event === "Notification" ? { notification_type: "permission_prompt" } : {});
  expect(sessions.get("mj-RIC-1")?.alert).toBe("Which database?");
});
it("falls back to the plain alert, and the answer clears it", () => {
  const { sessions, deps } = setup(meta());
  handleHook("mj-RIC-1", "PreToolUse", deps, { tool_input: { questions: "?" } });
  expect(sessions.get("mj-RIC-1")?.alert).toBe("claude is asking you a question");
  handleHook("mj-RIC-1", "PostToolUse", deps);
  expect(sessions.get("mj-RIC-1")).toMatchObject({ state: "running", alert: null });
});
```

- [ ] **Step 3: Run them.** Expected: FAIL on the alert text.
- [ ] **Step 4: Implement.** The question goes through `closingText`. Rule: while `current` is `needs-input` and `currentAlert` is neither null nor generic, PermissionRequest and Notification keep it. Generic: the three texts in `mapHook` (make them constants) and `STALL_ALERT` of `startupStall.ts`. If the capture contradicts `ask`, follow the capture and say so in the commit.
- [ ] **Step 5: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 6: Commit.** `feat(server): a session's alert is the question claude asked`

---

### Task 3: One look-up for state words

**Files:**
- Create: `apps/web/src/lib/sessionState.ts`; Delete: `apps/web/src/lib/sessionDot.ts`
- Modify: `components/StateBadge.tsx` and its callers (`LooseSessionRow`, `TicketCard`, `TicketSheet` x3, `TerminalPage`), `components/CommandPalette.tsx`, `lib/palette.ts`, `components/sidebar/SidebarRow.tsx`, `lib/sidebar.ts` (`sessionLabel`)
- Test: `apps/web/test/lib/sessionState.test.ts` (new), `sidebar.test.ts`, `palette.test.ts`

**Interfaces:**
- Produces:
  - `type Stateful = Pick<SessionMeta, "state" | "kind" | "endReason">`
  - `stateLook(s: Stateful): { word: string; text: string; dot: string; description?: string }` (`text` and `dot` are classes)
  - `<StateBadge session={Stateful} host? className? />`, replacing `state`/`endReason`
  - `PaletteItem.session?: Stateful`, replacing `state`
  - `sessionLabel(...).secondary` is `""` for a session without a ticket (no id suffix)

- [ ] **Step 1: Write the failing tests**

```ts
const look = (state: SessionState, kind: SessionKind = "claude") => stateLook({ state, kind, endReason: null });
it.each([
  ["running", "Working", "text-success", "bg-success"],
  ["idle", "Your turn", "text-foreground", "bg-foreground"],
  ["needs-input", "Needs you", "text-attention-foreground", "bg-attention"],
  ["starting", "Starting", "text-info", "bg-info"],
  ["ended", "Ended", "text-muted-foreground", "bg-muted-foreground/40"],
] as const)("%s reads %s", (state, word, text, dot) => expect(look(state)).toMatchObject({ word, text, dot }));
it("a live shell has no turns", () => {
  expect(look("running", "shell")).toMatchObject({ word: "Shell", text: "text-muted-foreground", dot: "bg-muted-foreground/40" });
});
it("an abnormal end keeps its reason in red", () => {
  expect(stateLook({ state: "ended", kind: "claude", endReason: "oom" })).toMatchObject({ word: endLook("oom").label, text: "text-danger" });
});
```

Update the two `sessionLabel` tests that expect a hex suffix to expect `""`.

- [ ] **Step 2: Run them.** `pnpm --filter @mojito/web exec vitest run test/lib/sessionState.test.ts test/lib/sidebar.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `stateLook` and move every caller to it. `StateBadge` draws `needs-input` as a filled amber pill (`bg-attention text-attention-foreground`) and every other state as its plain word in `text`, no border, so nothing reads as a button; an abnormal end keeps its tooltip.
- [ ] **Step 4: Run `pnpm test && pnpm typecheck`.** Expected: PASS, and `git grep -n SESSION_DOT apps/web` finds nothing.
- [ ] **Step 5: Commit.** `feat(web): Working, Your turn, Needs you, from one look-up`

---

### Task 4: The session list on Home

**Files:**
- Create: `apps/web/src/lib/homeSessions.ts`, `components/home/SessionList.tsx`, `components/home/SessionRow.tsx`
- Move: `components/board/EndedSessions.tsx` and the ended form of `LooseSessionRow` to `components/home/EndedSessions.tsx`
- Modify: `components/board/Board.tsx`, `Desk.tsx`, `ProjectSection.tsx` (they stop drawing sessions), `lib/board.ts`
- Delete: `components/board/LooseSessionRow.tsx`
- Test: `apps/web/test/lib/homeSessions.test.ts` (new), `board.test.ts`

**Interfaces:**
- Consumes: `SessionMeta.lastMessage`, `stateLook`.
- Produces, in `homeSessions.ts`:
  - `liveEverywhere(local: SessionMeta[], peers: PeerSnapshot[]): BoardSession[]`
  - `closingTail(text: string, max = 140): string`
  - `rowMessage(s: SessionMeta): { text: string; tone: "normal" | "muted" | "alert" } | null`
  - `sinceLabel(s: SessionMeta, now?: number): string | null`
  - `ticketTitle(s: BoardSession, tickets: TicketSummary[], peers: PeerSnapshot[]): string`
  - `offlineLine(peers: PeerSnapshot[]): string | null`
  - `endedLoose(sessions: SessionMeta[], tickets: TicketSummary[], projects: ProjectRow[]): SessionMeta[]`
- `<SessionList sessions tickets peers ended />`; a row's link carries `data-card-focus`.

- [ ] **Step 1: Write the failing tests** (factories as in `sidebar.test.ts`, peers as in `peers.test.ts`)

```ts
it("lists every live session, newest first across machines, whatever its state", () => {
  const here = [session("a", { createdAt: 1, state: "needs-input" }), session("b", { createdAt: 3 }), session("x", { state: "ended", createdAt: 9 })];
  const mac = peer("mac", [], { sessions: [session("c", { createdAt: 2 })] });
  const off = peer("box", [], { online: false, sessions: [session("d", { createdAt: 8 })] });
  expect(liveEverywhere(here, [mac, off]).map((s) => [s.id, s.host])).toEqual([["b", undefined], ["c", "mac"], ["a", undefined]]);
});
it("keeps the same id on two machines as two rows", () => {
  const rows = liveEverywhere([session("mj-mojito-git")], [peer("mac", [], { sessions: [session("mj-mojito-git")] })]);
  expect(new Set(rows.map(looseKey)).size).toBe(2);
});
it("closingTail keeps whole sentences from the end", () => {
  expect(closingTail(`${"Long start ".repeat(20)}ends. Tests pass. Merge it?`, 30)).toBe("Tests pass. Merge it?");
  expect(closingTail("Short one?")).toBe("Short one?");
  expect(closingTail(`${"word ".repeat(60)}end?`, 20)).toMatch(/^…(word )+end\?$/);
});
it.each([
  ["idle", "normal"], ["running", "muted"], ["starting", "muted"],
] as const)("a %s row shows the last message, %s", (state, tone) => {
  expect(rowMessage(session("a", { state, lastMessage: "Ready?" }))).toEqual({ text: "Ready?", tone });
});
it("a blocked row shows its alert, and an older peer's row nothing", () => {
  expect(rowMessage(session("a", { state: "needs-input", alert: "Which database?", lastMessage: "Old." }))).toEqual({ text: "Which database?", tone: "alert" });
  expect(rowMessage(session("a", { state: "idle", lastMessage: undefined }))).toBeNull();
});
it("says since when it waits, only when it waits", () => {
  const at = new Date(2026, 11, 14, 21, 50).getTime();
  const now = new Date(2026, 11, 15, 10, 0).getTime();
  expect(sinceLabel(session("a", { state: "idle", lastEventAt: at }), now)).toBe("since yesterday 21:50");
  expect(sinceLabel(session("a", { state: "running", lastEventAt: at }), now)).toBeNull();
  expect(sinceLabel(session("a", { kind: "shell", state: "running", lastEventAt: at }), now)).toBeNull();
});
it("names the offline machines", () => {
  expect(offlineLine([peer("mac", []), peer("box", [], { online: false })])).toBe("box is offline, its sessions are not shown.");
  expect(offlineLine([peer("a", [], { online: false }), peer("b", [], { online: false })])).toBe("a and b are offline, their sessions are not shown.");
  expect(offlineLine([peer("mac", [])])).toBeNull();
});
```

`endedLoose`: newest first; leaves out a ticket session whose ticket is in `tickets` under a mapped project; keeps one whose ticket left the board. `ticketTitle`: this board's title, else the peer's `ticketTitles`, else `""`.

- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `homeSessions.ts`.** `looseKey` and `BoardSession` stay in `board.ts`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Build `SessionRow` and `SessionList`.** One bordered panel with hairlines between rows. A row is one `<Link to={sessionHref(host, id)}>`:
  - wide grid `10px minmax(0,1fr) 200px 130px`: dot; name over message (at most 78ch); project over machine; `StateBadge` over since
  - below `@4xl` (the list's own container): name and word share line one, the message spans below, then project and machine
  - the text is `closingTail(message.text, 140)` on the wide grid and `closingTail(message.text, 80)` below it, both drawn and one hidden by CSS, so two lines always hold the closing question; `line-clamp-2` is only a guard against long words
  - project and machine wrap or truncate inside their own cell; nothing may cross into the state cell
  - the machine shows only with peers: `s.host ?? "this machine"`
  - heading "Sessions" with the count; "No sessions running."; `offlineLine` muted under the panel
- [ ] **Step 6: Ended sessions.** A closed `Collapsible` "N ended sessions" holding the rows newest first with project and `startedLabel`, an abnormal end's badge, Resume and Remove as today; "Remove all" keeps its two taps and deletes exactly the rows listed.
- [ ] **Step 7: Put `SessionList` at the top of `Board`**, fed from unfiltered data minus the rows in `useRemovingSessions`. Remove the session strip and ended groups from `Desk` and `ProjectSection`.
- [ ] **Step 8: Simplify `board.ts`.** `BoardSection` loses `loose` and its `project` is a `string` (no General); `groupBoard(projects, tickets)`; `filterBoard` keeps only its ticket rules; `deskLoose`, `splitLoose` go. Update `board.test.ts`, dropping only the tests about loose sessions.
- [ ] **Step 9: Run `pnpm test && pnpm typecheck`.** Expected: PASS.
- [ ] **Step 10: Commit.** `feat(web): every live session at the top of Home, with claude's last words`

---

### Task 5: The tickets section

**Files:**
- Create: `apps/web/src/lib/projectLine.ts`, `components/home/Tickets.tsx`, `TicketGroup.tsx`, `ProjectLine.tsx`, `CommandsMenu.tsx`
- Move: `components/board/Board.tsx` to `components/home/Home.tsx` (export `Home`; update `routes.tsx`)
- Modify: `components/board/FilterBar.tsx`, `BoardTicketCard.tsx`, `TicketCard.tsx`, `ProjectGroupHeading.tsx`, `index.css`, `lib/board.ts`
- Delete: `components/board/Desk.tsx`, `ProjectRail.tsx`, `ProjectSection.tsx`, `ProjectMenu.tsx`, `CommandButton.tsx`
- Test: `apps/web/test/lib/projectLine.test.ts` (new), `board.test.ts`

**Interfaces:**
- Produces: `projectLine(projects: ProjectRow[], tickets: TicketSummary[], selected: readonly string[]): { open: { project: string; count: number }[]; quiet: string[] }`; `pickProject(selected: readonly string[], project: string): string[]`; `LIST_ORDER = ["In Review", "In Progress", "Todo", "Other"]` in `board.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
it("splits projects by active tickets, Backlog not counted, in board order", () => {
  const tickets = [ticket("RIC-1", "Todo", "Weflo"), ticket("RIC-2", "QA", "Alpha"), ticket("RIC-3", "Backlog", "CV")];
  expect(projectLine([project("Weflo"), project("CV"), project("Alpha")], tickets, [])).toEqual({
    open: [{ project: "Alpha", count: 1 }, { project: "Weflo", count: 1 }], quiet: ["CV"],
  });
});
it("shows a picked project with nothing open, or no longer mapped, so it can be cleared", () => {
  expect(projectLine([project("CV")], [], ["CV", "Gone"])).toEqual({ open: [{ project: "CV", count: 0 }, { project: "Gone", count: 0 }], quiet: [] });
});
it("a pick shows only that project, and the lit one clears", () => {
  expect(pickProject([], "A")).toEqual(["A"]);
  expect(pickProject(["A", "B"], "B")).toEqual(["B"]);
  expect(pickProject(["B"], "B")).toEqual([]);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement `projectLine.ts`.** Run again. Expected: PASS.
- [ ] **Step 4: Build `ProjectLine`.** A wrapping line of buttons with `aria-pressed` and the `selection` wash; full project names, never truncated. "N with nothing open" is a menu: a project in it is picked by a tap; its last item is Add project (`/settings`). With exactly one picked project that is mapped here: Git graph, Docs, Pull, Push (`useGitSync`) and `CommandsMenu` (Clean first with its worktree count, the others, then Manage commands to `/settings#commands`; picking one opens `RunCommandSheet`, held outside the menu). Below `sm` the line scrolls sideways and the actions sit on a second one.
- [ ] **Step 5: Build `Tickets`.**
  - heading "Tickets" with the active count shown, then `FilterBar` in that row (`@container/toolbar` on it); `FilterBar` leaves project chips out, since the line shows them
  - `TaskStrip`, then `ProjectLine`
  - from `@5xl` the `deskColumns` grid, an empty column at `0.5fr`; below it the same columns in `LIST_ORDER` as one list, empty ones left out, status on the card. Both rendered, CSS picks one
  - `TicketGroup`: heading (dropped with one project picked), cards, the cap and "Show N more"
  - "N in the backlog" closed, opening when `backlogOpen` says so
  - the empty, loading, failed and "Nothing matches these filters" states of today's `Board`, inside this section: a failed ticket read must not hide the sessions
- [ ] **Step 6: Headings and cards.** `ProjectGroupHeading` is a plain `text-sm font-semibold` name with its muted count, 24px from the group above; remove `--group*` from `index.css`. `BoardTicketCard` passes no host to the card.
- [ ] **Step 7: Remove from `board.ts`** what nothing uses: `railRows`, `capActive`, `splitQuiet`, `isEmptySection`, and their tests.
- [ ] **Step 8: Run `pnpm test && pnpm typecheck && pnpm build`.** Expected: PASS; no zod in Home's chunk (`grep -l ZodError apps/web/dist/assets/*.js` lists at least one lazy chunk and never the entry `index-*.js` that `dist/index.html` loads).
- [ ] **Step 9: Commit.** `feat(web): tickets under the sessions, projects as one line`

---

### Task 6: One top bar

**Files:**
- Create: `components/TopBar.tsx`, `components/WaitingPill.tsx`, `components/PagesMenu.tsx`
- Modify: `Home.tsx`, `DockerPage.tsx`, `SchedulesPage.tsx`, `SettingsPage.tsx`, `GitGraphPage.tsx`, `DocsPage.tsx`, `AppShell.tsx`, `components/sheets/styles.ts`, `lib/palette.ts`, `CommandPalette.tsx`
- Delete: `components/board/Toolbar.tsx`, `components/NewActions.tsx`
- Test: `apps/web/test/safeArea.test.ts`, `palette.test.ts`

**Interfaces:**
- Produces: `<TopBar current?: "home" | "services" | "schedules" | "settings" project?: string | null host?: string | null phone?: "bar" | "none" children? />`; `<PagesMenu project? host? actions: boolean />`; `<WaitingPill className? />` (reads `useWaiting`); CSS variable `--top-bar`, the bar's published height, replacing `--board-toolbar`.
- Consumes: `useNewTicket`, `useNewSession`, `peerHref`.

- [ ] **Step 1: Change the tests first.** In `safeArea.test.ts`, `var(--sat)`, `var(--sar)` and `var(--sal)` are asserted on `src/components/TopBar.tsx`; the page files keep only the edges they still touch. In `palette.test.ts`: the page label is "Home"; an action item `{ id: "shortcuts", label: "Keyboard shortcuts", action: { kind: "shortcuts" } }` exists.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Build `TopBar`.** One sticky block (`z-10`, solid background, bottom border) whose first row is the bar and whose `children` are the page's own header row, so a page has one sticky element. The row: "Mojito"; the pages as links with `aria-current`; the waiting pill, absent on Home; New ticket in lime; New session outline. It publishes its height as `--top-bar` as `Toolbar` did. With peers, "Mojito" is followed by this machine's name, muted and truncating, and is a menu of the other machines: a plain link (`peerHref(peer, "/", token)`, same tab) each, an offline one disabled and marked "offline".
- [ ] **Step 4: The phone.** Below `sm` the row is "Mojito", the pill (off Home) and `PagesMenu`, with both New actions in the menu off Home. Home keeps its bottom bar with the two buttons, preselecting the one picked project like the bar. `phone="none"` hides the row there; Git graph and Docs use it and put `WaitingPill` and `PagesMenu` in their own header, below `sm` only.
- [ ] **Step 5: Use it on every page.** Home passes its single picked project, Git graph and Docs their project and host. Remove `SidebarToggle`, `NewActions` and Settings' Board link from the page headers; Back stays on the others. Replace `--board-toolbar` with `--top-bar`, also for Settings' sticky index and scroll margins.
- [ ] **Step 6: A way to the sidebar meanwhile.** Until Task 7 the pinned sidebar stays as it is; `TopBar` shows `SidebarToggle` first. Task 7 removes it.
- [ ] **Step 7: Palette.** "Home", and "Keyboard shortcuts" opening the list through `showShortcuts`.
- [ ] **Step 8: Run `pnpm test && pnpm typecheck`.** Expected: PASS.
- [ ] **Step 9: Commit.** `feat(web): one top bar, every page by its name`

---

### Task 7: The terminal page and its sidebar

**Files:**
- Modify: `components/terminal/TerminalPage.tsx`, `components/sidebar/SessionSidebar.tsx`, `SidebarRow.tsx`, `hooks/useSidebar.ts`, `components/AppShell.tsx`, `TopBar.tsx`, `lib/sidebar.ts`, `lib/peers.ts`, every page using `--dock-width`
- Delete: `components/sidebar/HostSection.tsx`, `PeerSection.tsx`, `SidebarToggle.tsx`, `lib/sidebarState.ts` and its test
- Test: `apps/web/test/lib/sidebar.test.ts`, `safeArea.test.ts`

**Interfaces:**
- Consumes: `liveEverywhere`, `ticketTitle`, `stateLook`, `byProject` (`board.ts`).
- Produces: `useSidebar(): { visible: boolean; wide: boolean; show(): void; hide(): void }` (`wide` is `(min-width: 1024px)`; storage key `mojito-sidebar-pinned` kept, `"0"` is hidden); `<SessionSidebar current={CurrentSession} onHide={() => void} />`.

- [ ] **Step 1: Write the failing tests.** In `sidebar.test.ts`, replace the `sidebarGroups` and `sessionCount` tests:

```ts
it("groups every machine's sessions under one project, General last, newest first", () => {
  const rows = liveEverywhere(
    [session("a", { project: "Beta", createdAt: 1 }), session("b", { project: null, createdAt: 5 })],
    [peer("mac", [], { sessions: [session("c", { project: "Beta", createdAt: 2 }), session("d", { project: "Alpha", createdAt: 3 })] })],
  );
  expect(byProject(rows).map((g) => [g.project, g.sessions.map((s) => s.id)])).toEqual([["Alpha", ["d"]], ["Beta", ["c", "a"]], [null, ["b"]]]);
});
```

In `safeArea.test.ts`, only `TerminalPage.tsx` must contain `[var(--dock-width)]`.

- [ ] **Step 2: Run them.** Expected: the safe-area one FAILS once the page list is cut to what the new design allows; the grouping one passes on existing functions and pins them.
- [ ] **Step 3: Rebuild `SessionSidebar`** as the docked `aside` only (`data-sidebar-docked`, `w-72`, insets as today): "Sessions" and Hide; `byProject` groups with a hairline between them; rows with dot, name (a ticket: id in mono, its title under it), machine with peers, state word at the right; New ticket and New session at the foot, preselecting the open session's project and host. Picking a row replaces the history entry; Cmd-click still opens a tab.
- [ ] **Step 4: Move it into `TerminalPage`**, drawn when `wide && visible` and the iOS keyboard is down. `AppShell` loses the sidebar, `setKeyboardUp`, `useKeyboardUp` and `useAppSidebar`; `TopBar` loses the toggle; the other pages lose `--dock-width`.
- [ ] **Step 5: The header.**
  - from `lg`: Sessions (only while hidden), Home, title, "project, machine", state badge, the alert as today, then Notes with its count, Git graph, Docs, labelled; New ticket and New session too while the sidebar is hidden
  - below `lg`: Home, the title over project, machine and state, Notes, then More with Git graph, Docs and both New actions
  - Home carries an amber dot, and says so to a screen reader, when the sidebar is not visible and `useWaiting()` holds a session other than this one
  - a ticket session keeps its Linear link and status; General still has no Git graph or Docs
  - the ended panel's "Back to the board" becomes "Back to Home", and so does `RouteError.tsx`'s link
- [ ] **Step 6: Remove** `sidebarGroups`, `sessionCount` and `waitingPeers` with their tests.
- [ ] **Step 7: Run `pnpm test && pnpm typecheck && pnpm build`.** Expected: PASS.
- [ ] **Step 8: Commit.** `feat(web): the sidebar belongs to the terminal page, by project`

---

### Task 8: Check it in a browser, then the docs

**Files:**
- Modify: `CLAUDE.md` (Server: live state, persistence; Web: board, project header, sidebar, peers, desktop and phone, keyboard, terminal, safe areas), `DESIGN.md` (Group Teal, rail, sidebar, toolbar, state pill words, layout), `docs/superpowers/specs/2026-12-15-sessions-first-home-design.md` only if something built differs

- [ ] **Step 1: A mock API in the scratch folder**, never in the repo: a small Node server on port 3799 answering the GET routes with fixtures accepting `/ws/events`, and answering `/ws/pty/<id>` with a screenful of text. Run Vite alone (`MOJITO_DEV_PORT=3799 pnpm --filter @mojito/web exec vite`) and open `http://localhost:5173/?token=demo`. No real token and no live session is involved.
- [ ] **Step 2: Look at Home, Services, Git graph, Docs, Settings and a terminal at 375, 1024 and 1512px, in both themes**, with these fixtures: no session; twelve sessions in every state across two machines; an offline peer; one project picked; a 60-character session name in "Telefin YW20005 — UI Operatore STI 5G"; a peer row without `lastMessage`; a failing `/api/tickets`. Expected: nothing overlaps or is cut by an edge, each action appears once per page, sessions stay on screen when tickets fail.
- [ ] **Step 3: Keyboard.** `j`/`k` go through the session rows, then the cards; Enter opens; `/`, `n`, `s`, `?` and Cmd-K work on Home; focus is visible everywhere.
- [ ] **Step 4: Fix what Steps 2 and 3 show**, re-running `pnpm test && pnpm typecheck` after each fix.
- [ ] **Step 5: Update `CLAUDE.md` and `DESIGN.md`** to the code as built. Remove what described the rail, host bands, pin, ⋮ menu and teal bands; record why the message's end is kept and why the generic alerts never replace a question.
- [ ] **Step 6: Final run.** `pnpm test && pnpm typecheck && pnpm build`. Expected: PASS.
- [ ] **Step 7: Commit.** `docs: the sessions-first Home`

Deploying (`make deploy`, on both machines) is the human's call, after the review.
