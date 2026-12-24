# Quick prompts: add, phone menu, projects and sync — Implementation Plan (RIC-671)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quick prompts belong to all projects or to one, sync between nodes by themselves, are added from the terminal with the typed text filled in, and are easy to pick on a phone.

**Architecture:** The rules (list, twins, refusals, edits, merge) are pure functions in `packages/shared` over one state `{items, gone}`. The server keeps that state in a settings key, edits it through one-prompt routes, and each `PeerLink` merges its peer's state in. The web has one form (terminal and Settings) and one menu with two shapes (dropdown, bottom sheet).

**Tech Stack:** TypeScript, zod 4, Hono, better-sqlite3, React 19, TanStack Query, shadcn/ui, vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-24-quick-prompts-projects-sync-design.md`

## Global Constraints

- Everything in English: code, comments, UI copy, errors.
- Text: trimmed, 1 to 4000 characters (`QUICK_PROMPT_MAX`), no NUL. 100 prompts (`QUICK_PROMPTS_MAX`), checked on a manual add only; a sync drops none.
- Dates are the server's, and strictly later than the one held for that id. `excluded` and order are per node: changing them alone is no edit.
- `quickPrompts.ts` in shared stays without zod (Home's chunk); schemas go in `quickPromptSchemas.ts`.
- A pick is inserted, never sent. Nothing here writes to the terminal but `term.paste` on a pick.
- Tailwind utilities, shadcn components and the `index.css` tokens only; lucide icons with `size`.
- Never touch tmux sessions other than ones you create, on a socket of their own (`tmux -L <name>`).
- Work in this worktree; commit after each task.

## Review Focus

1. **A page open since before a sync edits or moves a prompt a peer has just deleted**: a 404 with words, nothing else changed (Task 2).
2. **A prompt for a project this node does not map**: kept, synced on, listed in a peer's session of that project (Tasks 1, 2, 5).
3. **A peer whose clock runs ahead**: an edit made here after adopting its version still wins there (Task 1).
4. **A project renamed onto a text its new project already has**: both kept as twins, one listed, no crash or refusal (Task 1).
5. **Add tapped while claude shows a question, a menu or its starting screen**: an empty form, never the dialog's text (Task 4).

---

### Task 1: The shared rules

**Files:**
- Rewrite: `packages/shared/src/quickPrompts.ts`; test `packages/shared/test/quickPrompts.test.ts`
- Create: `packages/shared/src/quickPromptSchemas.ts` (exported from `index.ts`)

**Interfaces — produces** (the old exports stay until Task 2 removes their users):

```ts
export interface QuickPrompt { id: string; text: string; project: string | null; excluded: string[]; editedAt: string }
export interface QuickPromptGone { id: string; deletedAt: string }
/** `items` in this node's order, twins included; `gone` the deletes, kept for good. */
export interface QuickPromptsState { items: QuickPrompt[]; gone: QuickPromptGone[] }
export type QuickPromptsAnswer = QuickPromptsState;
export type QuickPromptDraft = Pick<QuickPrompt, "text" | "project" | "excluded">;
export const OLDEST_EDIT = "1970-01-01T00:00:00.000Z";

export function isQuickPromptId(id: string): boolean;              // /^qp-[0-9a-f]{16}$/
export function quickPromptsFromTexts(raw: unknown): QuickPromptsState; // RIC-660's string[]
export function readQuickPromptsState(raw: unknown, warn?: (problem: string) => void): QuickPromptsState;
export function listedQuickPrompts(items: QuickPrompt[]): QuickPrompt[];   // twins dropped, order kept
export function quickPromptsFor(items: QuickPrompt[], project: string | null): { own: QuickPrompt[]; general: QuickPrompt[] };
/** `except`: the prompt being edited; its twins are not held against it either. */
export function quickPromptRefusal(items: QuickPrompt[], draft: QuickPromptDraft, except?: string): string | null;
export function addQuickPrompt(s: QuickPromptsState, draft: QuickPromptDraft, id: string, now: string): QuickPromptsState;
export function editQuickPrompt(s: QuickPromptsState, id: string, draft: QuickPromptDraft, now: string): QuickPromptsState;
export function removeQuickPrompt(s: QuickPromptsState, id: string, now: string): QuickPromptsState;
export function moveQuickPrompt(s: QuickPromptsState, id: string, delta: -1 | 1): QuickPromptsState;
export function renameQuickPromptsProject(s: QuickPromptsState, from: string, to: string, now: string): QuickPromptsState;
export function unskipProject(s: QuickPromptsState, project: string): QuickPromptsState;
/** `mapped`: this node's projects. Answers `mine` itself when nothing changes. */
export function mergeQuickPrompts(mine: QuickPromptsState, theirs: QuickPromptsState, mapped: string[]): QuickPromptsState;
// quickPromptSchemas.ts
export const QuickPromptBody;     // {text, project: string|null, excluded default []} → canonicalExcluded, [] for one project
export const QuickPromptMoveBody; // {delta: -1 | 1}
```

Decisions the signatures leave open:
- Every function that changes nothing answers the same object, so callers skip the write by `===`.
- `quickPromptsFromTexts` ids: `qp-` + 16 hex from two seeded FNV-1a 32-bit runs over the text; `editedAt` is `OLDEST_EDIT`.
- Stamp for id X: `now`, or 1 ms after the latest date held for X (item or gone) when that is not earlier.
- Newer of two records of one id: later date; equal, a delete; equal, the greater `JSON.stringify([text, project])`.
- Adopting an existing id replaces it in place and keeps this node's `excluded` while both versions are general; a new one goes last with `excluded` limited to `mapped`. An adopted delete removes the item.
- Twins: same text and same `project`. Listed: the later `editedAt`, then the greater id. `editQuickPrompt` and `removeQuickPrompt` delete the other twins (dated `now` by the same stamp rule).
- `editQuickPrompt` changing only `excluded` keeps `editedAt`.
- `moveQuickPrompt` swaps with the neighbour of the same `project` among the listed.
- `quickPromptRefusal`, in order: `"Text required"`, ``At most ${QUICK_PROMPT_MAX} characters``, `"This quick prompt already exists"` (same text, and same project or either general). With `except`, a draft whose text and project are unchanged is never a repeat.
- `quickPromptsFor` drops twins itself; `own` is empty for `null`; a general one skipped there, or with the text of an own one, is left out.

- [ ] **Step 1: Write the failing tests.** Helper `p(id, over)` gives `{id: "qp-" + id.padStart(16, "0"), text: "t" + id, project: null, excluded: [], editedAt: T1, ...over}`; `T0 < T1 < T2 < T3` are ISO dates.

```ts
describe("quickPromptsFromTexts", () => {
  it("gives the same text the same id on every node, general and oldest", () => {
    const [a, b] = [quickPromptsFromTexts(["x", "y"]), quickPromptsFromTexts(["y"])];
    expect(a.items[1]).toEqual(b.items[0]);
    expect(isQuickPromptId(a.items[0].id)).toBe(true);
    expect(a.items[0]).toMatchObject({ text: "x", project: null, excluded: [], editedAt: OLDEST_EDIT });
  });
  it("answers none for what is no list, and drops a bad or repeated text alone", () => {
    expect(quickPromptsFromTexts({}).items).toEqual([]);
    expect(quickPromptsFromTexts([" a ", 1, "a", "b"]).items.map((i) => i.text)).toEqual(["a", "b"]);
  });
});

describe("mergeQuickPrompts", () => {
  const st = (items: QuickPrompt[], gone: QuickPromptGone[] = []) => ({ items, gone });
  it("joins two lists, a new one last, and is the same object when nothing changes", () => {
    const mine = st([p("1")]);
    const joined = mergeQuickPrompts(mine, st([p("2")]), []);
    expect(joined.items.map((i) => i.id)).toEqual([p("1").id, p("2").id]);
    expect(mergeQuickPrompts(joined, st([p("2")]), [])).toBe(joined);
  });
  it("takes the later edit in place, keeping this node's Skip on", () => {
    const mine = st([p("1", { excluded: ["Web"] }), p("2")]);
    const out = mergeQuickPrompts(mine, st([p("1", { text: "new", editedAt: T2 })]), ["Web"]);
    expect(out.items[0]).toMatchObject({ text: "new", excluded: ["Web"], editedAt: T2 });
  });
  it("limits an arriving prompt's Skip on to the projects mapped here, and keeps an unmapped project", () => {
    const out = mergeQuickPrompts(st([]), st([p("1", { excluded: ["Ios", "Web"] }), p("2", { project: "Ios" })]), ["Web"]);
    expect(out.items[0].excluded).toEqual(["Web"]);
    expect(out.items[1].project).toBe("Ios");
  });
  it("lets the later of a delete and an edit win, and a delete on a tie", () => {
    const gone = (deletedAt: string) => st([], [{ id: p("1").id, deletedAt }]);
    expect(mergeQuickPrompts(st([p("1")]), gone(T2), []).items).toEqual([]);
    expect(mergeQuickPrompts(st([p("1")]), gone(T1), []).items).toEqual([]);
    expect(mergeQuickPrompts(gone(T1), st([p("1", { editedAt: T2 })]), [])).toMatchObject({ items: [{ editedAt: T2 }], gone: [] });
    expect(mergeQuickPrompts(gone(T2), st([p("1")]), []).items).toEqual([]);
  });
  it("converges whichever way round, equal dates and twins included", () => {
    const a = st([p("1", { text: "a" }), p("2", { text: "same" })], [{ id: p("4").id, deletedAt: T2 }]);
    const b = st([p("1", { text: "b" }), p("3", { text: "same", editedAt: T2 }), p("4")]);
    const seen = (s: QuickPromptsState) => listedQuickPrompts(s.items).map((i) => [i.id, i.text]).sort();
    const [ab, ba] = [mergeQuickPrompts(a, b, []), mergeQuickPrompts(b, a, [])];
    expect(seen(ab)).toEqual(seen(ba));
    expect(seen(ab)).toEqual([[p("1").id, "b"], [p("3").id, "same"]]);
  });
});

describe("edits", () => {
  it("dates an edit after the version held, even one from a clock ahead", () => {
    const out = editQuickPrompt({ items: [p("1", { editedAt: T3 })], gone: [] }, p("1").id, { text: "new", project: null, excluded: [] }, T1);
    expect(Date.parse(out.items[0].editedAt)).toBe(Date.parse(T3) + 1);
  });
  it("does not date a change of Skip on alone", () => {
    const out = editQuickPrompt({ items: [p("1")], gone: [] }, p("1").id, { text: "t1", project: null, excluded: ["Web"] }, T2);
    expect(out.items[0]).toMatchObject({ excluded: ["Web"], editedAt: T1 });
  });
  it("deletes the twins with the listed one, on an edit and on a remove", () => {
    const twins = { items: [p("1", { text: "x" }), p("2", { text: "x", editedAt: T2 })], gone: [] };
    expect(removeQuickPrompt(twins, p("2").id, T3)).toMatchObject({ items: [], gone: [{ deletedAt: T3 }, { deletedAt: T3 }] });
    const edited = editQuickPrompt(twins, p("2").id, { text: "y", project: null, excluded: [] }, T3);
    expect(edited.items.map((i) => i.text)).toEqual(["y"]);
    expect(edited.gone.map((g) => g.id)).toEqual([p("1").id]);
  });
  it("moves within the project's own group", () => {
    const s = { items: [p("1"), p("2", { project: "Web" }), p("3")], gone: [] };
    expect(moveQuickPrompt(s, p("3").id, -1).items.map((i) => i.id)).toEqual([p("3").id, p("2").id, p("1").id]);
    expect(moveQuickPrompt(s, p("1").id, -1)).toBe(s);
  });
  it("renames a project as an edit, onto a text it already has too, and in Skip on without one", () => {
    const s = { items: [p("1", { text: "x", project: "Web" }), p("2", { text: "x", project: "Site" }), p("3", { excluded: ["Web"] })], gone: [] };
    const out = renameQuickPromptsProject(s, "Web", "Site", T2);
    expect(out.items[0]).toMatchObject({ project: "Site", editedAt: T2 });
    expect(out.items[2]).toMatchObject({ excluded: ["Site"], editedAt: T1 });
    expect(listedQuickPrompts(out.items).filter((i) => i.project === "Site")).toHaveLength(1);
  });
});

describe("quickPromptRefusal", () => {
  const items = [p("1", { text: "x" }), p("2", { text: "y", project: "Web" })];
  const draft = (text: string, project: string | null) => ({ text, project, excluded: [] });
  it.each([
    ["x", "Web", true], ["y", null, true], ["y", "Web", true], ["y", "Ios", false], ["z", null, false],
  ])("%s for %s: refused %s", (text, project, refused) => {
    expect(quickPromptRefusal(items, draft(` ${text} `, project)) !== null).toBe(refused);
  });
  it("does not hold a prompt against itself, nor an unchanged one against a pair a rename made", () => {
    expect(quickPromptRefusal(items, draft("x", null), items[0].id)).toBeNull();
    const pair = [p("1", { text: "x" }), p("2", { text: "x", project: "Web" })];
    expect(quickPromptRefusal(pair, draft("x", null), pair[0].id)).toBeNull();
  });
});

describe("quickPromptsFor", () => {
  const items = [p("1", { excluded: ["Web"] }), p("2", { text: "x" }), p("3", { text: "x", project: "Web" }), p("4", { project: "Ios" })];
  it("gives a project its own and the general ones it does not skip, a text once", () => {
    expect(quickPromptsFor(items, "Web")).toEqual({ own: [items[2]], general: [] });
    expect(quickPromptsFor(items, "Ios")).toEqual({ own: [items[3]], general: [items[0], items[1]] });
  });
  it("gives General the general ones only", () => {
    expect(quickPromptsFor(items, null)).toEqual({ own: [], general: [items[0], items[1]] });
  });
});
```
  Also `readQuickPromptsState`: valid entries kept, one bad item, one bad delete, a repeated id and an id both live and gone (the newer record kept) each handled alone with **one** warning; not an object → empty with a warning. And `QuickPromptBody`: trims; refuses blank, 4001 characters, NUL, `project: ""`; sorts `excluded`; empties it when `project` is set.
- [ ] **Step 2:** `pnpm --filter @mojito/shared test` → FAIL (missing exports).
- [ ] **Step 3:** Implement the two files as above.
- [ ] **Step 4:** Same command → PASS; `pnpm typecheck` → clean.
- [ ] **Step 5:** `git commit -m "feat(shared): quick prompts per project, and their merge (RIC-671)"`

### Task 2: Server storage, routes and projects

**Files:**
- Modify: `apps/server/src/db/settings.ts`, `apps/server/src/http/app.ts`, `apps/server/src/http/routes/projects.ts`, `packages/shared/src/{api,types,events,quickPrompts}.ts`
- Create: `apps/server/src/http/routes/quickPrompts.ts`; test `apps/server/test/http/quickPrompts.test.ts`
- Tests to change: `settings.test.ts`, `projects.test.ts` (server), `quickPrompts.test.ts` (shared), `launch.test.ts` (web fixture)

**Interfaces:**
- Consumes: Task 1.
- Produces: `SettingsRepo.quickPrompts(): QuickPromptsState`, `SettingsRepo.setQuickPrompts(s: QuickPromptsState): void`; the event `{ type: "quickPrompts.changed" }`; and the routes, each success answering the whole `QuickPromptsAnswer`:

| Route | Body | Refusals |
|---|---|---|
| `GET /api/quick-prompts` | | |
| `POST /api/quick-prompts` (201) | `QuickPromptBody` | 400 body; 409 a repeat, or `at most 100 quick prompts` |
| `POST /api/quick-prompts/:id` | `QuickPromptBody` | 400 id or body; 404 `quick prompt not found: it may have been deleted on another machine`; 409 a repeat |
| `POST /api/quick-prompts/:id/move` | `QuickPromptMoveBody` | 400; 404 as above |
| `POST /api/quick-prompts/:id/remove` | | 400; one already gone is a 200 |

- Settings key `quickPromptList`. While it is absent, `quickPrompts()` answers `quickPromptsFromTexts` of the old key, which is never written nor removed. Bad stored entries warn once, as the commands do.
- `quickPrompts` leaves `Settings`, `SettingsBody` and `defaultSettings`; the old `readQuickPrompts` and `QuickPromptsBody` are deleted with their tests.
- New ids: `qp-` + `randomBytes(8)` hex. No `await` between reading the state and writing it. The event is emitted only when the state changed. The cap counts the listed ones.
- Project rename → `renameQuickPromptsProject`; removal → `unskipProject` only (the prompts stay: a removal here must not delete them on a node that still has the project).

- [ ] **Step 1: Write the failing tests**, on `setup()` of `test/http/setup.ts`:
  - `"serves RIC-660's texts as general prompts until the first write, and leaves the old key alone"`: insert `quickPrompts = ["a","b"]` in the table; GET gives both with `OLDEST_EDIT`; after a POST the old row's value is unchanged and GET gives three.
  - `"adds, edits, moves and removes one prompt, dating it and announcing each"`: checks 201, `editedAt` from `deps.now`, the order after a move, `gone` after a remove, and one `quickPrompts.changed` per change (none for a move at the end of its group).
  - `"refuses a repeat, and the 101st"` → 409; nothing stored, no event.
  - `"answers 404 for an edit or a move of a prompt a peer deleted, and 200 for its remove"`; the state is unchanged.
  - `"refuses an id of another shape"` → 400.
  - `"keeps a project no node maps here"`: POST with `project: "Nowhere"` → 201.
  - In `projects.test.ts`: `"a rename takes the quick prompts along, dated"` and `"a removal keeps the project's quick prompts and only un-skips it"`.
  - In `settings.test.ts`: `"no longer carries quick prompts"` (`body` has no `quickPrompts` key; a PUT with one is a 200 that stores nothing).
- [ ] **Step 2:** `pnpm --filter @mojito/server test test/http` → FAIL.
- [ ] **Step 3:** Implement. Web code still using the old fields is moved over in Task 5; until then `pnpm typecheck` fails in `apps/web` only.
- [ ] **Step 4:** Server and shared tests and their typechecks → PASS.
- [ ] **Step 5:** `git commit -m "feat(server): quick prompts one at a time, per project (RIC-671)"`

### Task 3: Sync over the peer links

**Files:** modify `apps/server/src/peers/link.ts`, `apps/server/src/main.ts`; test `apps/server/test/peers/link.test.ts`, create `apps/server/test/peers/quickPromptsSync.test.ts`

**Interfaces:**
- Consumes: `mergeQuickPrompts`, `readQuickPromptsState`, `SettingsRepo.quickPrompts/setQuickPrompts`.
- Produces: `PeerLinkDeps.settings` also picks `"quickPrompts" | "setQuickPrompts"`; new `PeerLinkDeps.projects?: () => string[]` (main passes the mapped names; absent = none).

`syncQuickPrompts()` runs beside `syncTouchKeys()` after the open's reads, and on the peer's `quickPrompts.changed`: reads `/api/quick-prompts`, merges, and if the state is another object stores it and emits `quickPrompts.changed` on this bus. Best effort in the same way. The merge reads this node's state after the answer has arrived.

- [ ] **Step 1: Write the failing tests.** In `link.test.ts`: `"merges the peer's quick prompts on open and on its quickPrompts.changed, announcing a change only"`; `"an older peer's 404 leaves it online and logs nothing"`. In `quickPromptsSync.test.ts`, two apps from `setup()` with a `PeerLink` each, whose `fetch` calls the other's `app.request` and whose socket forwards the other's bus:
  - `"joins the two lists at first, one prompt for a text on both"`;
  - `"an add, an edit and a delete on one reach the other, which then falls silent"` (events counted on both buses, no ping-pong);
  - `"a delete made while apart is not undone by the other's old copy"`;
  - `"each keeps its own order and Skip on"`.
- [ ] **Step 2:** Run both files → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS, then the whole server suite.
- [ ] **Step 5:** `git commit -m "feat(server): quick prompts follow you to every node (RIC-671)"`

### Task 4: Reading claude's input box

**Files:** create `apps/web/src/lib/terminal/claudeInput.ts`, test `apps/web/test/lib/terminal/claudeInput.test.ts`; modify `apps/web/src/lib/terminal/terminalText.ts`

**Interfaces — produces:**

```ts
export interface ClaudeInput { text: string; /** What is not on screen. */ missing: "paste" | "cut" | null }
/** What is typed in claude's input box, or null when no box is on screen. */
export function readClaudeInput(buffer: InputBufferLike, cols: number): ClaudeInput | null;
// terminalText.ts, taken out of `seam`, which then calls it:
export function wrapGlue(row: string, next: string, width: number): "" | " " | null;
```
`InputBufferLike` is `BufferLike` whose lines also have `getCell(x): { isDim(): number } | undefined` (xterm's own shape).

Verified on claude 2.1.358, 2026-12-24, at 60 columns (`·` is a no-break space, U+00A0):

```
────────────────────────────      ─── ↑ 21 more ──────────────
❯·Read the ticket … to start        row 22
  with brainstorming or …           row 23
────────────────────────────      ────────────────────────────
```
- The box is what lies between the last two rule rows: `/^─{3,}( .+ ─+)?$/` once right-trimmed. Status lines follow it.
- Its first row starts with `❯·`, or `!·` in bash mode (the text is then `!` plus the rest), unless the top rule says `↑ N more`. Anything else is null. A menu's `❯ 1.` has a plain space.
- Every row has a 2-column margin; claude wraps at `cols - 4`. Rows join with `wrapGlue(row, next, cols - 4)`, null being a line break; a row starting with a space is always a new line.
- A row is read up to its first dim cell after the margin: the suggestion (`Try "…"`) is dim, focused or not.
- `missing`: `"cut"` when either rule says `more`; else `"paste"` when the text has `[Pasted text #…]` or `[Image #…]` (four pasted lines are already collapsed). The label stays in the text.

- [ ] **Step 1: Write the failing tests**, with a fake buffer padding rows with spaces to `cols` and marking dim ranges, on the captured screens: typed (`"short prompt"`); wrapped at 60 columns (`"Read the ticket from Linear and decide whether to start with brainstorming or with a plan for it"`); a word cut across rows (`"https://example.com/" + "a".repeat(90) + " end"`: 36 of the `a` on the first row, 54 on the second, `end` on the third); two short lines stay two; an indented second line keeps its indent; dim suggestion → `{text: "", missing: null}`; typed `/rev` then dim `iew` → `"/rev"`; tall → `missing: "cut"`, text starting `row 22`; `[Pasted text #1 +3 lines]` → `"paste"`; `!· ls` → `"! ls"`; null for a permission dialog (`❯ 1. Yes`), for a screen with no rule and for one rule only. The existing `terminalText.test.ts` must pass unchanged.
- [ ] **Step 2:** Run the file → FAIL. **Step 3:** Implement. **Step 4:** Run it and `terminalText.test.ts` → PASS.
- [ ] **Step 5:** `git commit -m "feat(web): read what is typed in claude's input (RIC-671)"`

### Task 5: The web's data, the form and Settings

**Files:**
- Rewrite: `apps/web/src/hooks/useQuickPrompts.ts`, `apps/web/src/components/settings/QuickPromptsCard.tsx`
- Create: `apps/web/src/components/QuickPromptSheet.tsx`, `apps/web/src/components/ProjectScopeFields.tsx`
- Modify: `apps/web/src/lib/quickPrompts.ts` (keep `insertIntoDraft`, drop the rest), `lib/queryKeys.ts`, `hooks/useEvents.ts`, `hooks/useSettingsList.ts`, `components/settings/CommandDialog.tsx`
- Test: `apps/web/test/lib/quickPrompts.test.ts`

**Interfaces — produces:**

```ts
// queryKeys: qk.quickPrompts = ["quickPrompts"]; quickPromptsMutationKey is deleted
export function useQuickPrompts(): {
  items: QuickPrompt[] | undefined;   // listed (no twins); undefined until read
  error: Error | null;
  add(draft: QuickPromptDraft): Promise<void>;
  edit(id: string, draft: QuickPromptDraft): Promise<void>;
  move(id: string, delta: -1 | 1): void;      // toasts its own failure
  remove(id: string): Promise<void>;
};
// lib/quickPrompts.ts
export function quickPromptGroups(items: QuickPrompt[], mapped: string[]): { project: string | null; here: boolean; prompts: QuickPrompt[] }[];
export interface Prefill { text: string; missing: "paste" | "cut" | null }
export function quickPromptPrefill(draft: string | null, input: ClaudeInput | null): Prefill;
// QuickPromptSheet: `prompt` null adds
<QuickPromptSheet prompt={QuickPrompt | null} prefill?={Prefill} project?={string | null} onClose={() => void} />
// ProjectScopeFields: the Project select and Skip on, taken out of CommandDialog as they are
<ProjectScopeFields idPrefix project excluded choices={string[]} mapped={string[]} onProject onExcluded={(update: (excluded: string[]) => string[]) => void} />
```
- The writes share one mutation scope; each answer goes into the cache. `quickPrompts.changed` invalidates `qk.quickPrompts`.
- The form: Text, `ProjectScopeFields`, Save, and Delete when editing (`confirmTap`, "Tap again to delete", off after 3 s). It starts on All projects; `project` (the session's) is only added to the choices when not mapped here. Refusals and server errors show in the form, which stays open with its text. Notes: `paste` → "Claude hides a long paste or an image: put that part here yourself." `cut` → "Claude shows only part of a long prompt: this is what was on screen."
- On a coarse pointer the sheet opens without focusing a filled field (the keyboard would hide the form), and closing gives the focus to nothing.
- Settings card: groups with headings, "not on this machine" when `here` is false; a row is a button (two lines, "Not on …") opening the form, then ↑ ↓; an Add button. With peers, the description ends "Shared with your other machines."

- [ ] **Step 1: Write the failing tests:** `quickPromptGroups` (general first, then projects by name, no empty group, `here` false for an unmapped project and true for general); `quickPromptPrefill` (a non-blank draft wins; a blank or null one gives the input; neither gives `{text: "", missing: null}`). Delete the tests of the removed helpers. In `test/hooks/settingsEcho.test.ts`: `quickPrompts.changed` invalidates `qk.quickPrompts`, and its quick prompts write case is dropped with the key.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement.
- [ ] **Step 4:** Make `QuickPromptsMenu` compile against `items` (a flat list for now; Task 6 reshapes it), then `pnpm test && pnpm typecheck` → PASS in every package.
- [ ] **Step 5:** `git commit -m "feat(web): quick prompts per project, one form (RIC-671)"`

### Task 6: The menu, and Add from the terminal

**Files:** modify `apps/web/src/components/terminal/QuickPromptsMenu.tsx`, `TerminalPage.tsx`, `Composer.tsx`

**Interfaces:**
- Consumes: `quickPromptsFor`, `useQuickPrompts`, `QuickPromptSheet`, `quickPromptPrefill`, `readClaudeInput`.
- Produces: `ComposerHandle.draft(): string`; `QuickPromptsMenu` props gain `project: string | null` and `onAdd(): void`.

- `place="header"`: the dropdown as it is, grouped. `place="bar"`: a `SHEET_CONTENT_CLASS` bottom sheet capped at `max-h-[85dvh]`; the list scrolls, the foot does not. Rows `min-h-14 px-4 py-3 text-base line-clamp-3`, divided; the foot has Add and Manage side by side, paying `--sab`. It keeps opening on click, not on pointerdown.
- Headings only when both groups have prompts. Empty: "No quick prompts yet", with Add and Manage still there.
- `onAdd` reads the prefill at that moment (Compose's draft if open, else `readClaudeInput(term.buffer.active, term.cols)`) and opens the form, held by `TerminalPage` and keyed by `scope` as the other panels. Neither the draft nor claude's input changes. When the form closes the focus goes as after a pick (`onClosed`).
- The TerminalPage comment saying claude's typed text cannot be read is corrected.

- [ ] **Step 1:** Implement. `pnpm test && pnpm typecheck && pnpm build` → PASS.
- [ ] **Step 2: Check in a browser**, against `pnpm dev` with its own state dir and port, on a scratch project and a session started for this:
  - 390×844 with touch: the bar's button opens the sheet; rows are at least 56px (measured); a pick is inserted and not sent; into Compose when open.
  - 1440×900: the dropdown, its groups, Add.
  - Add with text typed in claude, wrapped, after a paste of ten lines, with Compose open, and with a question on screen.
  - Settings: add, edit, Skip on, move, delete with two taps.
  - Two dev servers with different `MOJITO_NAME`, state and port, each the other's peer: an add, an edit and a delete cross over, and a delete made while one is stopped holds when it returns.
- [ ] **Step 3:** Fix what that finds, with a test wherever the fault is in pure code. Stop only the processes started here.
- [ ] **Step 4:** `git commit -m "feat(web): pick a quick prompt with a thumb, add the one just typed (RIC-671)"`

### Task 7: Documentation

**Files:** modify `CLAUDE.md`, `docs/superpowers/specs/2026-12-17-quick-prompts-design.md`

- [ ] **Step 1:** `CLAUDE.md`: rewrite the Quick prompts entries (server, terminal, Settings card), the shared exports list, the touch keys' "the one setting synced automatically", and the Peers paragraph. Say why: random ids, twins, a removal that keeps the prompts, the text read off the screen and its limits. The old spec gets one line pointing to the new one.
- [ ] **Step 2:** `pnpm test && pnpm typecheck && pnpm build` → PASS.
- [ ] **Step 3:** `git commit -m "docs: quick prompts per project and synced (RIC-671)"`
