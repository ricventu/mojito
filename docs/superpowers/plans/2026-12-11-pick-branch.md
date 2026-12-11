# Pick any branch on the git graph Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The strip under the git page's header gets a menu of every branch; picking one (`?branch=<name>`) highlights it with its ahead/behind and Changes, as a ticket's branch is today.

**Architecture:** The server resolves `branch` against the ref entries it already reads (never handing the name to git) and lists the branches on the graph's first page. The web adds `branch` to the url codec, threads it wherever `ticket` goes, and renders the strip's branch name as a `DropdownMenu`.

**Tech Stack:** Hono 4 (server), React 19 + react-router + TanStack Query + shadcn `DropdownMenu` (web), vitest everywhere.

**Spec:** `docs/superpowers/specs/2026-12-11-pick-branch-design.md`

## Global Constraints

- `ticket` and `branch` are exclusive: the route answers 400 `ticket and branch are exclusive` when both are sent; the url codec keeps `ticket` when both are present.
- A branch name never reaches git as an argument: it is matched against the listed refs; git gets the hash.
- `isValidBranchName`: 1–255 characters, no control character (`\x00-\x1f`, `\x7f`), no space, none of `~ ^ : ? * [ \`, not starting with `-` or `/`. A shape check only.
- Bad shape → 400 `invalid branch`.
- `branches` is only on the first page (`skip=0`), optional in the type (an older peer sends none).
- A pick **pushes**; it drops `ticket`, `commit`, `changes`, `file`, `from`.
- Strip copy: `No branch <name>` (a pick not found, or an older peer's mismatch), `No branch for <ticket>`, `Pick a branch`, `Checked out: <name>`, `Checked out`, `Local`, `On origin`.
- A pick that is its base's twin (same name once a leading `origin/` is dropped) never says "merged".
- English copy; Tailwind utilities and existing shadcn components only; lucide icons with `size`.
- `gitKeys` stay outside `qk`; the graph stays a snapshot.

## Review Focus

1. **Older peer ignores `branch=`** and answers its checkout: the strip must read `No branch <name>`, not the checkout's line — Task 3 test.
2. **Picking local `main`** (base `origin/main`, ahead 0, tips differ) must not read "merged into origin/main" — Task 3 test.
3. **A url with both `ticket` and `branch`** must not send both to the server (a 400 would blank the page) — Task 3 codec test.
4. **A name matching only a tag** (`v1`) must not be highlighted — Task 2 test.
5. **A detached HEAD with no ticket** still shows the strip with "Pick a branch" when branches exist — Task 4 manual check.

---

### Task 1: Shared types and `isValidBranchName`

**Files:**
- Modify: `packages/shared/src/git.ts`
- Test: `packages/shared/test/git.test.ts`

**Interfaces:**
- Produces:
  - `export interface GraphBranch { name: string; kind: "local" | "remote"; worktree?: true; checkedOut?: true }` — `checkedOut` marks the local branch HEAD points at in the project's checkout.
  - `GitGraphPage.branches?: GraphBranch[]` (doc comment: first page only; absent from an older peer).
  - `export const isValidBranchName: (s: string) => boolean`.

- [ ] **Step 1: Write the failing test** in `packages/shared/test/git.test.ts`:

```ts
describe("isValidBranchName", () => {
  it("takes ordinary names, remote names and slashes", () => {
    for (const n of ["main", "origin/main", "ricventu/ric-648-remove-unused-apis", "fix.v2_x", "a".repeat(255)])
      expect(isValidBranchName(n)).toBe(true);
  });
  it("refuses empty, too long, a leading - or /, spaces, controls and git's specials", () => {
    for (const n of ["", "a".repeat(256), "-x", "/x", "a b", "a\tb", "a\x00b", "a\x7fb", "a~1", "a^", "a:b", "a?", "a*", "a[b", "a\\b"])
      expect(isValidBranchName(n)).toBe(false);
  });
});
```

- [ ] **Step 2: Run** `pnpm --filter @mojito/shared test -- git` — FAIL (`isValidBranchName` not exported).
- [ ] **Step 3: Implement** the type, the optional field and `isValidBranchName` (a regex beside `TICKET_RE`).
- [ ] **Step 4: Run** the same command — PASS.
- [ ] **Step 5: Commit** `feat(shared): GraphBranch and isValidBranchName`.

---

### Task 2: Server — resolve `branch`, list branches, route

**Files:**
- Modify: `apps/server/src/git/ticketBranch.ts` (add `findNamedBranch`)
- Modify: `apps/server/src/git/graph.ts` (`listBranches`, `readGraph`/`readHighlight` take `branch`)
- Modify: `apps/server/src/http/routes/gitGraph.ts` (`GitReader.graph` opts, query parsing)
- Test: `apps/server/test/git/ticketBranch.test.ts`, `apps/server/test/git/graph.test.ts`, `apps/server/test/git/graph.integration.test.ts`, `apps/server/test/http/gitGraph.test.ts`

**Interfaces:**
- Consumes: `GraphBranch`, `isValidBranchName` (Task 1).
- Produces:
  - `findNamedBranch(entries: RefEntry[], name: string): { name: string; hash: string } | null` — non-tag ref whose `ref.name === name`; a local one wins over a remote one of the same name.
  - `listBranches(entries: RefEntry[], checkedOut: string | null): GraphBranch[]` — locals then `origin/` remotes; each group newest committer date first, then name ascending; tags excluded; `worktree: true` carried from the entry; `checkedOut: true` on the local named `checkedOut`. Optional flags are absent, never `false`.
  - `readGraph(cwd, opts: { skip: number; ticket: string | null; branch: string | null }, run)`; first page carries `branches` (`[]` for an empty repo), later pages none.
  - `GitReader.graph(cwd, { skip, ticket, branch })`.

- [ ] **Step 1: Write the failing tests.**
  - `ticketBranch.test.ts` › `findNamedBranch`: exact `origin/feature-x` found with its hash; `feature-x` finds the local one when both `feature-x` (local) and `origin/feature-x` exist; `v1` with only a tag `v1` → `null`; `feat` (a prefix) → `null`.
  - `graph.test.ts` › `listBranches`: given entries `main` (local, date 300), `old` (local, worktree, date 100), `origin/main` (remote, 300), `origin/zz` (remote, 300), `v1` (tag) and `checkedOut = "main"`, expect exactly
    ```ts
    [
      { name: "main", kind: "local", checkedOut: true },
      { name: "old", kind: "local", worktree: true },
      { name: "origin/main", kind: "remote" },
      { name: "origin/zz", kind: "remote" },
    ]
    ```
  - `graph.integration.test.ts`:
    - `"highlights a branch picked by name"`: `readGraph(repo, { skip: 0, ticket: null, branch: "side" }, readGit)` → `highlight` matches `{ branch: "side", base: "origin/main" }`, `tip` = `git rev-parse side`.
    - `"has no highlight for a branch the repo lacks, and still lists the branches"`: `branch: "nope"` → `highlight` null, `branches` contains `{ name: "main", kind: "local", checkedOut: true }`.
    - `"does not highlight a tag picked as a branch"`: `branch: "v1"` → `highlight` null.
    - `"lists branches on the first page only"`: the existing skip test's `next.branches` is `undefined`.
    - Update every existing `readGraph(…, { skip, ticket })` call to pass `branch: null`, and the empty-repo `toEqual` to include `branches: []`.
  - `http/gitGraph.test.ts`:
    - existing `toHaveBeenCalledWith` expectations gain `branch: null`;
    - `?branch=origin%2Ffeature-x` → reader called with `{ skip: 0, ticket: null, branch: "origin/feature-x" }`;
    - `?branch=-x` → 400 `{ error: "invalid branch" }`, reader not called;
    - `?ticket=RIC-5&branch=main` → 400 `{ error: "ticket and branch are exclusive" }`, reader not called.
- [ ] **Step 2: Run** `pnpm --filter @mojito/server test -- git` — the new tests FAIL.
- [ ] **Step 3: Implement.** `readHighlight` picks `branch ? findNamedBranch(entries, branch) : ticket ? findTicketBranch(…) : checkout`; the rest of it is unchanged (`defaultBase`, counts). `listBranches` gets `symbolicHead` as `checkedOut`. The route checks the shape, then exclusivity, before calling the reader.
- [ ] **Step 4: Run** `pnpm --filter @mojito/server test` and `pnpm typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(server): highlight a branch picked by name; list branches on the graph`.

---

### Task 3: Web logic — url codec, query key, strip text

**Files:**
- Modify: `apps/web/src/lib/git/url.ts`, `apps/web/src/lib/queryKeys.ts` (`gitKeys.graph`), `apps/web/src/lib/git/highlight.ts`, `apps/web/src/hooks/useGitGraph.ts`
- Test: `apps/web/test/lib/git/url.test.ts`, `apps/web/test/lib/git/highlight.test.ts`

**Interfaces:**
- Consumes: `isValidBranchName`, `GraphHighlight` (shared).
- Produces:
  - `GitView.branch: string | null`; `gitHref` writes `branch` (key order: `host, ticket, branch, changes, commit, file, from`).
  - `gitKeys.graph(host, project, ticket, branch)` → `["git", host ?? "", project, "graph", ticket, branch]`.
  - `useGitGraph(host, project, ticket, branch)`: adds `&branch=<encoded>` when set.
  - `highlightSummary(h: GraphHighlight | null, pick: { ticket: string | null; branch: string | null }): { branch: string | null; detail: string } | null` — `branch` is the name the strip's menu trigger shows (null when no branch is shown), `detail` the rest of the line.

- [ ] **Step 1: Write the failing tests.**
  - `url.test.ts`: `parseGitSearch("?branch=origin/feature-x")` → `branch: "origin/feature-x"`; `?branch=-x` → `branch: null`; `?ticket=RIC-5&branch=main` → `ticket: "RIC-5", branch: null`; `gitHref("Mojito", { host: "mac", branch: "origin/x" })` → `/git/Mojito?host=mac&branch=origin%2Fx`.
  - `highlight.test.ts` — rewrite the `highlightSummary` cases to the new shape (`h()` = branch `ric-505-git`, base `origin/main`, 3 ahead, 12 behind) and add the new ones:
    ```ts
    const none = { ticket: null, branch: null };
    expect(highlightSummary(null, none)).toBeNull();
    expect(highlightSummary(null, { ticket: "RIC-505", branch: null })).toEqual({ branch: null, detail: "No branch for RIC-505" });
    expect(highlightSummary(null, { ticket: null, branch: "gone" })).toEqual({ branch: null, detail: "No branch gone" });
    // an older peer ignored branch= and answered its checkout
    expect(highlightSummary(h(), { ticket: null, branch: "other" })).toEqual({ branch: null, detail: "No branch other" });
    expect(highlightSummary(h({ base: "", baseTip: "" }), none)).toEqual({ branch: "ric-505-git", detail: "" });
    expect(highlightSummary(h({ tip: "b", ahead: 0, merged: true }), none)).toEqual({ branch: "ric-505-git", detail: " · even with origin/main" });
    expect(highlightSummary(h({ ahead: 0, merged: true }), { ticket: "RIC-505", branch: null })).toEqual({ branch: "ric-505-git", detail: " · merged into origin/main" });
    expect(highlightSummary(h({ ahead: 0, merged: true }), { ticket: null, branch: "ric-505-git" })).toEqual({ branch: "ric-505-git", detail: " · merged into origin/main" });
    expect(highlightSummary(h({ ahead: 0, merged: true }), none)).toEqual({ branch: "ric-505-git", detail: " · 0 ahead · 12 behind origin/main" });
    // the base's twin never reads merged
    expect(highlightSummary(h({ branch: "main", ahead: 0, behind: 2, merged: true }), { ticket: null, branch: "main" })).toEqual({ branch: "main", detail: " · 0 ahead · 2 behind origin/main" });
    expect(highlightSummary(h(), none)).toEqual({ branch: "ric-505-git", detail: " · 3 ahead · 12 behind origin/main" });
    ```
- [ ] **Step 2: Run** `pnpm --filter @mojito/web test -- git` — FAIL.
- [ ] **Step 3: Implement** the codec, key, hook and `highlightSummary`. Update the one existing caller of `highlightSummary` and `gitKeys.graph` in `GitGraphPage.tsx` only as far as needed to typecheck (`{ ticket, branch: null }` is fine until Task 4).
- [ ] **Step 4: Run** `pnpm --filter @mojito/web test` and `pnpm typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(web): branch in the git url, query key and strip text`.

---

### Task 4: Web UI — the branch menu and threading `branch`

**Files:**
- Create: `apps/web/src/components/git/BranchMenu.tsx`
- Modify: `apps/web/src/components/git/GitGraphPage.tsx`, `apps/web/src/components/git/CommitSheet.tsx` (and `ChangesView.tsx` if it builds hrefs with `ticket`)
- Modify: `CLAUDE.md` (the Git graph paragraphs, server and web)

**Interfaces:**
- Consumes: everything above.
- Produces: `BranchMenu({ label, branches, current, onPick }: { label: string; branches: GraphBranch[]; current: string | null; onPick: (branch: string | null) => void })` — `current` null = the checkout item is checked; `onPick(null)` = the checkout.

- [ ] **Step 1: `BranchMenu`.** A shadcn `DropdownMenu`; the trigger is a ghost `Button` size `xs` in `font-mono` holding `label` and a `ChevronDown` (size 12), at least the strip's height on touch (`Button` already does 32px on `pointer-coarse`). Content: a `DropdownMenuRadioGroup` (value = `current ?? ""`) with the item `Checked out: <name>` (the branch with `checkedOut`) or `Checked out` when none, then a labelled `Local` group and an `On origin` group (a group with no branch is not drawn); a worktree branch shows lucide `FolderGit2` size 12 with `aria-label="checked out in a worktree"`, as `RefChip`. Content scrolls: `max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto`.
- [ ] **Step 2: Thread `branch` in `GitGraphPage`.** `view.branch` goes to `useGitGraph`, `gitKeys.graph` (Reload), `highlightSummary(highlight, { ticket, branch })`, `queryId`, the first-load scroll (it runs when `ticket || branch`), the Changes link and every row's `gitHref`, and `CommitSheet` (new prop `branch`, added to its `where` and to every `gitHref` it builds, as `ticket` is).
- [ ] **Step 3: The strip.** Shown when `summary` or `first?.branches?.length`. With branches: when `summary?.branch` is set, `BranchMenu` with that label then `detail` as muted mono text; when it is null, `detail` (if any) then `BranchMenu` labelled `Pick a branch`. Without branches (older peer): today's plain text, `summary.branch + summary.detail` (or `detail` alone). Changes button unchanged. `current` = `view.branch ?? (ticket ? highlight?.branch ?? null : null)`. `onPick(name)` → `navigate(gitHref(project, { host, branch: name }))` (push; `null` → `gitHref(project, { host })`).
- [ ] **Step 4: `CLAUDE.md`.** Server Git graph paragraph: `…/git/graph?skip&ticket&branch` (`branch` matched against the listed refs only — `findNamedBranch`, never passed to git; `isValidBranchName`; exclusive with `ticket`), and the first page's `branches` (`listBranches`). Web Git graph page paragraph: `branch` joins the view state; the strip's branch name is a menu (`BranchMenu`) of every branch, a pick pushes; a twin of the base never reads "merged"; an older peer's mismatch reads "No branch <name>".
- [ ] **Step 5: Verify.** `pnpm test && pnpm typecheck` — PASS. Then the controller runs `pnpm dev` (state in `~/.local/state/mojito-dev`) and checks at 1440 and 390 wide on a project with several branches: pick a non-ticket branch → chain and Changes follow, Back returns to the previous pick; pick `main` → no "merged"; `?branch=nope` → "No branch nope" with the menu; a ticket url → the menu checks the ticket's branch. Stop the dev server afterwards.
- [ ] **Step 6: Commit** `feat(web): pick any branch from the git graph's strip; docs`.
