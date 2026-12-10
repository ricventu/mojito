# Branch changes and a scrolling diff view — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Changes" view of a branch (its net diff against its base, or its merge commit once merged), and one scrolling diff view of every file — with the file list as an index — for both a branch and a commit.

**Architecture:** Two read-only server routes (`…/git/compare`, `…/git/compare/diff`) in `git/compare.ts` beside `commit.ts`, relayed to peers. On the web, the url gains `changes=1`; a new `ChangesView` renders a file list as lazy-loaded, collapsible diff sections, used by `CommitSheet` and by a branch body of the same sheet. Per-file line counts come from `--numstat`.

**Tech Stack:** Node 22 + Hono + git CLI (server), React 19 + TanStack Query + react-router + Tailwind 4 (web), vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-branch-changes-design.md`

## Global Constraints

- Server git: read-only, through `readGit` (10 s); hashes `isValidHash` then resolved (`rev-parse --verify -q --end-of-options <h>^{commit}`); paths as `:(top,literal)<path>`; `-M`, `--no-color`, `--no-ext-diff` on every diff.
- Caps: `MAX_FILES` 300 listed (rest counted as `moreFiles`), `MAX_PATCH` 256 KB per patch via `parsePatch`.
- A branch range always uses the merge base — never a two-dot diff of base and head.
- A `GitError` is a 409 with git's words (≤ 500 chars); an unknown hash is a 404.
- Both new routes are GETs on the peer relay table.
- `gitKeys` stay outside `qk`; `staleTime: Infinity`, no focus refetch.
- Copy is English; colours only through the `index.css` tokens (`text-success`/`danger`/`warning`/`info`).
- Only Tailwind utilities + shadcn components; lucide icons with `size`.
- Pure logic in `apps/web/src/lib`, unit-tested in node (no jsdom).
- History: jumping between files **replaces**; the open view is one history entry.

## Review Focus

1. A branch forked before `main` moved on: files changed only on `main` must not appear in its Changes (Task 2: `"lists only the branch's own files when main moved on"`).
2. A fresh ticket branch `main` has moved past, with a later side-branch merge whose history contains the tip: Changes is "no changes of its own", never that other merge (Task 2: `"never takes a later side branch's merge"`).
3. A rename inside the branch: listed as `R` with `from`, and its diff is a rename, not a delete + add (Task 2: `"keeps a rename a rename"`).
4. A path git would read as a glob (`src/[id].ts`): the file's diff is that file's only (Task 2: `"reads a bracketed path literally"`).
5. A peer on an older Mojito: Changes says "<peer> runs an older Mojito" rather than "Commit not found" (Task 6: `changesError` tests).

---

### Task 1: Line counts on a commit's files

**Files:**
- Modify: `packages/shared/src/git.ts` (`CommitFile`)
- Modify: `apps/server/src/git/commit.ts`
- Test: `apps/server/test/git/commit.test.ts`, `apps/server/test/git/commit.integration.test.ts`

**Interfaces:**
- Produces: `CommitFile` gains `added?: number; removed?: number` (both absent for a binary file). `parseNumstat(out: string): Map<string, { added: number; removed: number } | null>` keyed by the new path (null = binary). `withCounts(files: CommitFile[], counts: Map<…>): CommitFile[]`. Both exported from `commit.ts`, reused by Task 2.

- [ ] **Step 1: Write the failing tests**

In `commit.test.ts`:
```ts
describe("parseNumstat", () => {
  it("reads counts, a binary file as null, and a rename by its new path", () => {
    // -z numstat: "a\tr\tpath\0", a rename "a\tr\t\0old\0new\0", binary "-\t-\tpath\0"
    const out = "3\t1\tsrc/a.ts\0-\t-\tlogo.png\0" + "2\t0\t\0old.ts\0new.ts\0";
    expect(parseNumstat(out)).toEqual(new Map([
      ["src/a.ts", { added: 3, removed: 1 }],
      ["logo.png", null],
      ["new.ts", { added: 2, removed: 0 }],
    ]));
  });
});
describe("withCounts", () => {
  it("adds counts by path and leaves a binary or unknown file without them", () => {
    const files = [{ status: "M", path: "src/a.ts" }, { status: "A", path: "logo.png" }, { status: "D", path: "gone.ts" }];
    const counts = new Map([["src/a.ts", { added: 3, removed: 1 }], ["logo.png", null]]);
    expect(withCounts(files, counts)).toEqual([
      { status: "M", path: "src/a.ts", added: 3, removed: 1 },
      { status: "A", path: "logo.png" },
      { status: "D", path: "gone.ts" },
    ]);
  });
});
```
In `commit.integration.test.ts`, extend the existing `readCommit` test of `renameCommit`: every listed file has numeric `added`/`removed`, and the renamed file's entry is keyed on its new path.

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/server && npx vitest run test/git/commit.test.ts test/git/commit.integration.test.ts`
Expected: FAIL — `parseNumstat` is not exported.

- [ ] **Step 3: Implement**

`readCommit` runs a third call in its `Promise.all`: `show --format= --numstat -z -M --diff-merges=first-parent <full>`, and returns `withCounts(files, parseNumstat(out))` before the `MAX_FILES` slice. Add the two optional fields to `CommitFile` with a doc line ("absent for a binary file, and from an older peer").

- [ ] **Step 4: Run to verify they pass** (same command). Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(server): line counts on a commit's files"`

---

### Task 2: `git/compare.ts` — a branch's changes and one file's diff

**Files:**
- Modify: `packages/shared/src/git.ts` (`BranchChanges`)
- Create: `apps/server/src/git/compare.ts`
- Test: `apps/server/test/git/compare.integration.test.ts` (real git, the config isolation of `graph.integration.test.ts`)

**Interfaces:**
- Consumes: `parseNameStatus`, `parsePatch`, `parseNumstat`, `withCounts`, `MAX_FILES` from `commit.ts` (export `resolve` from there too, as `resolveCommit`).
- Produces:
```ts
// shared
export type BranchChanges =
  | { kind: "open"; mergeBase: string; head: string; commits: number; files: CommitFile[]; moreFiles: number }
  | { kind: "merged"; commit: string }
  | { kind: "none"; reason: "even" | "no-own-commits" };
// server
export function readBranchChanges(cwd: string, base: string, head: string, run: GitRun): Promise<BranchChanges | null>; // null: a hash git does not know
export function readBranchDiff(cwd: string, base: string, head: string, path: string, from: string | null, run: GitRun): Promise<CommitDiff | null>;
```

- [ ] **Step 1: Write the failing tests**

Build in a temp repo: `main` with `a.txt`; branch `feat` from it; on `feat` commit `f.txt` then a second commit editing `f.txt`; on `main` commit `m.txt` after the fork. Tests (each asserts exact values):
- `"lists only the branch's own files when main moved on"`: `readBranchChanges(repo, main, feat)` → `kind: "open"`, `commits: 2`, `files` paths `["f.txt"]` (no `m.txt`), `mergeBase` = the fork commit, `files[0].added` = the net line count.
- `"keeps a rename a rename"`: on another branch `git mv a.txt b.txt` + edit → files `[{ status: "R", from: "a.txt", path: "b.txt", … }]`; `readBranchDiff(…, "b.txt", "a.txt")` patch contains no `deleted file`.
- `"reads a bracketed path literally"`: the branch adds `src/[id].ts` and `src/i.ts`; `readBranchDiff(…, "src/[id].ts", null)` patch has only the first file's line.
- `"answers merged with the commit that brought it in"`: `git merge --no-ff feat` on `main` → `{ kind: "merged", commit: <that merge> }`.
- `"never takes a later side branch's merge"`: branch `fresh` at `main`'s tip with no commits; then on `main`: a branch `side` forked from that tip, one commit, `merge --no-ff side` → `readBranchChanges(main, fresh)` is `{ kind: "none", reason: "no-own-commits" }`.
- `"answers no-own-commits for a fast-forward merge"`: `merge --ff-only feat` → that.
- `"answers even when the tips match"` → `{ kind: "none", reason: "even" }`.
- `"answers null for a hash git does not know"`: `"0".repeat(40)` as head → null.

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/server && npx vitest run test/git/compare.integration.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `readBranchChanges` and `readBranchDiff`**

Resolve both hashes (null if either is unknown). Equal → `even`. `merge-base --is-ancestor head base` (exit 0 yes, 1 no, other → throw):
- not an ancestor (open): `mergeBase = merge-base base head`; `commits = rev-list --count mergeBase..head`; files from `diff --name-status -z -M mergeBase head` and `diff --numstat -z -M mergeBase head` → `withCounts`, sliced at `MAX_FILES`.
- an ancestor (merged): the merge rule, exactly as the spec words it:
```
m = first line of `rev-list --reverse --first-parent --ancestry-path head..base`
parents = `rev-list --parents -n 1 m` minus m itself
if parents.length > 1 and NOT is-ancestor(head, parents[0]) → { kind: "merged", commit: m }
else → { kind: "none", reason: "no-own-commits" }
```
`readBranchDiff` recomputes the merge base (an `open` range only; a merged/even pair answers null) and runs `diff --no-color --no-ext-diff -M <mergeBase> <head> -- <:(top,literal) paths>` through `parsePatch`.

- [ ] **Step 4: Run to verify they pass** (same command). Expected: PASS, 8 tests.

- [ ] **Step 5: Commit** — `git commit -m "feat(server): a branch's changes against its base"`

---

### Task 3: Routes and relay

**Files:**
- Modify: `apps/server/src/http/routes/gitGraph.ts` (`GitReader`, routes)
- Modify: `apps/server/src/peers/relay.ts`
- Test: `apps/server/test/http/gitGraph.test.ts`, `apps/server/test/peers/relay.test.ts`

**Interfaces:**
- Consumes: Task 2's functions.
- Produces: `GitReader.compare(cwd, base, head): Promise<BranchChanges | null>`, `GitReader.compareDiff(cwd, base, head, path, from): Promise<CommitDiff | null>`. Routes `GET /api/projects/:name/git/compare?base&head` → `BranchChanges`; `GET …/git/compare/diff?base&head&path&from` → `CommitDiff`.

- [ ] **Step 1: Write the failing tests** (mirroring the commit routes' tests, `withReader` gains `compare`/`compareDiff` spies)
- answers the reader's `BranchChanges`, called with the expanded checkout and both hashes;
- 400 `{error: "invalid commit hash"}` for a missing or malformed `base` or `head`, reader not called;
- 404 `{error: "commit not found"}` when the reader answers null;
- diff: 400 without `path`, 400 on a NUL in `path`/`from`, `from` passed or null;
- a `GitError` is a 409 with git's words;
- relay: `matchRelay("GET", ["projects","Web","git","compare"])` → `/api/projects/Web/git/compare`, and `…/compare/diff` likewise.

- [ ] **Step 2: Run to verify they fail** — `cd apps/server && npx vitest run test/http/gitGraph.test.ts test/peers/relay.test.ts` → FAIL (404s).

- [ ] **Step 3: Implement** both routes with the existing `checkout` and `guarded` helpers; `defaultGitReader` binds `readGit`. Two GET entries on the relay table under the git graph's.

- [ ] **Step 4: Run to verify they pass.** Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(server): compare routes, relayed to peers"`

---

### Task 4: Url, keys, hooks, closing

**Files:**
- Modify: `apps/web/src/lib/git/url.ts`, `apps/web/src/lib/git/sheetNav.ts`, `apps/web/src/lib/queryKeys.ts`, `apps/web/src/hooks/useGitGraph.ts`
- Test: `apps/web/test/lib/git/url.test.ts`, `apps/web/test/lib/git/sheetNav.test.ts`

**Interfaces:**
- Produces:
  - `GitView.changes: boolean`; `parseGitSearch` sets it only for `changes=1` **and** no valid `commit`; `file`/`from` now survive with `changes` too (a file of the branch). `gitHref(project, { changes: true })` writes `changes=1`.
  - `closeMove(index: number): CloseMove` — `index <= 0` → `replace`, else `{ kind: "back", steps: 1 }`. `diffEntryState` and `DiffEntryState` are deleted.
  - `gitKeys.compare(host, project, base, head)`, `gitKeys.compareDiff(host, project, base, head, file, from)`.
  - `useBranchChanges(host, project, base: string | null, head: string | null)` (enabled when both set), `useBranchDiff(host, project, base, head, file, from, enabled: boolean)`; `useDiff` gains the same trailing `enabled` argument (the lazy sections).

- [ ] **Step 1: Write the failing tests**
- url: `parseGitSearch("changes=1")` → `changes: true`; `"changes=1&commit=<40 hex>"` → `changes: false`, `commit` kept; `"changes=1&file=a.ts"` → `file: "a.ts"`; `"changes=yes"` → false; round-trip `gitHref("Web", { ticket: "RIC-1", changes: true })` → `/git/Web?ticket=RIC-1&changes=1`.
- sheetNav: replace the file's tests with `closeMove(0)` → replace, `closeMove(1)` and `closeMove(5)` → back 1.

- [ ] **Step 2: Run to verify they fail** — `cd apps/web && npx vitest run test/lib/git` → FAIL.

- [ ] **Step 3: Implement** the codec, `closeMove`, keys and hooks (same `staleTime: Infinity` as `useDiff`; `CommitSheet`'s call to `closeMove` drops its first and third arguments; `diffEntryState` leaves `FileRow` — Task 5 removes `FileRow` anyway).

- [ ] **Step 4: Run to verify they pass**, plus `pnpm typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(web): changes in the git url; one-entry sheet close"`

---

### Task 5: `ChangesView` — every file's diff in one scroll, in the commit sheet

**Files:**
- Create: `apps/web/src/lib/git/changes.ts`, `apps/web/src/components/git/ChangesView.tsx`
- Modify: `apps/web/src/components/git/DiffView.tsx` (becomes `PatchBody`: the patch rendering only, no header, no route), `apps/web/src/components/git/CommitSheet.tsx`
- Test: `apps/web/test/lib/git/changes.test.ts`

**Interfaces:**
- Consumes: Task 4's `useDiff(…, enabled)`, `GitView.file`.
- Produces:
  - `COLLAPSE_LINES = 400`; `initialCollapse(file: CommitFile, countsKnown: boolean): string | null` — the reason a section starts closed, or null. In order: `"Deleted"` for status `D`; `"Binary"` when the file has no counts and `countsKnown` (some file in the list has counts — an older peer sends none, and then nothing is called binary); `"Large diff · N lines"` when `added + removed > COLLAPSE_LINES`.
  - `fileId(file: CommitFile): string` — `${from ?? ""}\0${path}` (the React key and the scroll target id, base64url-encoded for the DOM id).
  - `<ChangesView files moreFiles loadDiff currentFile onPick />` where `loadDiff: (file: CommitFile, enabled: boolean) => UseQueryResult<CommitDiff>` is a hook-shaped prop (the commit passes `useDiff`, the branch `useBranchDiff`), `currentFile: string | null` (url `file`), `onPick(file)` replaces the url's `file`/`from`.
  - `<PatchBody diff={CommitDiff} />` from `DiffView.tsx`.

- [ ] **Step 1: Write the failing tests** for `initialCollapse` and `fileId`:
- `{status:"D", path:"x"}` → `"Deleted"` (with or without counts);
- `{status:"M", path:"x", added: 300, removed: 101}` → `"Large diff · 401 lines"`; 400 total → null;
- `{status:"A", path:"logo.png"}` with `countsKnown: true` → `"Binary"`; with `countsKnown: false` (older peer) → null;
- `fileId` differs for a rename and a plain file of the same path.

- [ ] **Step 2: Run to verify they fail** — `cd apps/web && npx vitest run test/lib/git/changes.test.ts`.

- [ ] **Step 3: Implement `changes.ts`, then the view**
- One `<section>` per file: a sticky header button (status letter in `CommitSheet`'s `STATUS` colours — move `STATUS` into `changes.ts`; `from → path`; `+a` `text-success`, `−r` `text-danger`) toggling the body; `aria-expanded`.
- Lazy: a section's `enabled` flips true once an `IntersectionObserver` (`rootMargin: "600px 0px"`, root = the scroll box) sees it, and stays true; until then a placeholder `h-24`. A collapsed section never fetches.
- Index: the sheet body is an `@container`; from `@3xl` the file list is a sticky column (`w-64`) left of the sections, below it a "N files ▾" `DropdownMenu` above them. The file whose section top is nearest above the scroll box's top is `aria-current` (scroll-spy over the section elements). A pick: open the section if collapsed, `scrollIntoView({ block: "start" })`, `onPick` (url **replace**).
- On mount with `currentFile` set: scroll to it once.
- `CommitSheet`: the details block (author, refs, message) stays on top; the file list and the `file`-replaces-details branch go — `ChangesView` follows the message in the same scroll box. `SheetDescription` reads "The commit's message and every file's diff." Delete `FileRow`.

- [ ] **Step 4: Run** `cd apps/web && npx vitest run test/lib/git && cd ../.. && pnpm typecheck`. Expected: PASS.

- [ ] **Step 5: Look at it** — `pnpm dev`, open a commit of this repo with ≥ 5 files at 1440px and 390px: the index beside / as a menu, a pick scrolls and Back still closes the sheet, a large file starts closed, network shows diffs fetched only as sections near the viewport.

- [ ] **Step 6: Commit** — `git commit -m "feat(web): every file's diff in one scroll, the list as an index"`

---

### Task 6: The branch's Changes on the git page

**Files:**
- Modify: `apps/web/src/lib/git/changes.ts`, `apps/web/src/components/git/CommitSheet.tsx` (a `branch` body), `apps/web/src/components/git/GitGraphPage.tsx`
- Test: `apps/web/test/lib/git/changes.test.ts`

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces:
  - `changesRange(h: GraphHighlight | null): { base: string; head: string } | null` — `{ base: h.baseTip, head: h.tip }` when `h?.base` and `h.tip !== h.baseTip`, else null (the strip's button shows iff non-null).
  - `changesError(e: unknown, host: string | null): string` — a peer (host non-null) answering a 404 whose message is not `"commit not found"` → `` `${host} runs an older Mojito` ``; any other 404 → `"Commit not found"`; else the message.
  - `noChangesText(reason: "even" | "no-own-commits", base: string): string` — `even` → `` `No changes: even with ${base}` ``; `no-own-commits` → `"No changes of its own: merged with a fast-forward, or nothing committed yet"`.

- [ ] **Step 1: Write the failing tests** for the three functions with the exact strings above (including `changesRange` null for no highlight, no base, and equal tips).

- [ ] **Step 2: Run to verify they fail.**

- [ ] **Step 3: Implement**
- `GitGraphPage`: under the strip text, a `Button variant="outline" size="xs"` "Changes" (lucide `FileDiff`) when `changesRange(highlight)`; it pushes `gitHref(project, { host, ticket, changes: true })`. With `view.changes`, render the sheet's branch body once page 0 has loaded (spinner until then; `changesRange` null → `noChangesText("even", …)` or "No branch to compare").
- Branch body: header = branch name, then `N commits · M files` and `against <base> from <mergeBase short>`; `ChangesView` with `useBranchDiff` bound to the range. `kind: "merged"` → `navigate(gitHref(project, { host, ticket, commit }), { replace: true })`. `kind: "none"` → `noChangesText`. Errors through `changesError`.
- Closing: `closeMove(historyIndex())`, as the commit body.

- [ ] **Step 4: Run** `cd apps/web && npx vitest run test/lib/git && cd ../.. && pnpm typecheck`. Expected: PASS.

- [ ] **Step 5: Look at it** on a Factorybook ticket branch that is open (if none, a scratch branch in this repo) and on a merged one (RIC-651): open shows only its files; merged lands on the merge commit; ✕ returns to the graph.

- [ ] **Step 6: Commit** — `git commit -m "feat(web): a branch's changes from the git page's strip"`

---

### Task 7: Ticket sheet entry, docs, ship check

**Files:**
- Modify: `apps/web/src/components/sheets/TicketSheet.tsx`, `CLAUDE.md`

**Interfaces:**
- Consumes: `gitHref(…, { changes: true, host })`; the sheet's existing `live` and `onPeer`.

- [ ] **Step 1: Implement** — the Git/Docs grid becomes three buttons: Git, Changes (`FileDiff`), Docs. Git and Changes carry `host: live ? null : (onPeer?.peer.name ?? null)`; Docs is unchanged.

- [ ] **Step 2: CLAUDE.md** — in the Git graph server bullet: the compare routes, the merged rule in one sentence, `numstat` counts; relay table list gains "the branch compare"; in the Git graph page bullet: `changes`, `ChangesView` (lazy sections, index beside from `@3xl`, file picks replace), `closeMove` is one step; the ticket sheet's Git/Changes follow the session's host.

- [ ] **Step 3: Verify** — `pnpm test && pnpm typecheck && pnpm build`. Expected: all pass, build succeeds.

- [ ] **Step 4: Look at it** — from an In Review ticket's sheet, Changes opens the branch view; ✕ lands on the board; on a ticket whose session runs on the peer, Changes opens with `?host=`.

- [ ] **Step 5: Commit** — `git commit -m "feat(web): Changes on the ticket sheet; docs"`
