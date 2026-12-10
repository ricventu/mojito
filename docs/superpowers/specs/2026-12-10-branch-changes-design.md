# Branch changes and a scrolling diff view

Date: 2026-12-10. Status: approved 2026-12-10. Reviewed by a builder check (three points, settled below).

## Intent

Review a ticket's branch **before it is merged**: everything the branch changed, as one diff, as if
it were squashed into a single commit — without squashing anything. Also after it is merged, less
often. Today the git graph shows one commit at a time, and a branch of eight commits is eight
diffs, some undoing others.

The second half: reading a commit's diff is one file at a time (the file list → a file's diff in
its place → ‹ back to the list → the next file). A review reads every file in order, so the diff
view becomes one scroll of every file, with the file list as an index. The commit sheet gets the
same view.

## Goals

- A **Changes** view of a branch: the files it changed and their diffs, measured from where it left
  its base (`origin/main`) to its tip — only the branch's own work, however far `main` moved since.
- Reachable in one tap from where a review starts: the git page's strip of the highlighted branch,
  and the ticket sheet (beside its Git button).
- A **merged** branch shows the diff of the merge commit that brought it in (its first-parent diff,
  which is the branch squashed). Factorybook merges every branch with a GitLab merge commit.
- One **scrolling diff view** for both a commit and a branch: every file's diff one after the other,
  each under a sticky header (status, path, +added −removed) that collapses it; the file list is a
  jump index beside the diffs when there is room, a menu at the top when there is not (phone).
- Phone complete: the same view, one column.

## Non-goals

- **Uncommitted work** in the branch's worktree is not shown — only commits. A session commits
  before it moves a ticket to In Review. (My call; a later addition could append "uncommitted" as
  one more section.)
- No review state: no comments, no "viewed" checkmarks, no approve.
- No side-by-side (split) diff: unified only, as today.
- No compare-any-two-refs picker. The base is the highlighted branch's base, as the strip already
  computes it (`defaultBase`).
- No fetch: the view shows the refs as the graph last read them (Reload fetches, since e57f25d).

## Anti-goals

- A view that silently shows the wrong range: `main...branch` must use the merge base, never a
  two-dot diff (which would show `main`'s newer commits as reverted by the branch).
- Loading every file's diff up front on a branch of 200 files.
- A file jump that stacks history entries: Back from the view must still close it.

## Constraints

- Server git is read-only and goes through `readGit` (10 s); hashes are checked with `isValidHash`
  and resolved before use; paths go as `:(top,literal)<path>` (see `commit.ts`).
- Caps as for a commit: 300 files listed (`MAX_FILES`, the rest counted), 256 KB per file's patch
  (`MAX_PATCH`, cut at a line end).
- The git page's state is the url (`lib/git/url.ts` is the one codec); `gitKeys` stay outside `qk`.
- Every new route is on the peer relay table (GET only), so a peer's branch reviews in this client.
- The commit sheet is a bottom sheet below `sm`, a centred dialog from `sm`, a panel beside the
  graph from `xl` (`--commit-panel`, at most 48rem). The branch view uses the same container.

## Approaches considered

1. **One scroll of every file's diff, the file list as an index** (picked). A review is reading
   everything in order; here that is scrolling. Costs a new view component and lazy loading.
2. **One file at a time with ‹ › and a file menu.** Close to today, simpler; a review is a tap per
   file. Rejected: the point is reading a whole branch.
3. (For the merged case) **Reconstruct the branch's range from its fork point** (`merge-base
   --fork-point`, reflogs). Rejected: reflogs are per clone and expire; the merge commit already
   holds the squash wherever one exists.

## Design

### What a branch's changes are

From the graph's highlight (`GraphHighlight`: `tip`, `baseTip`, page 0 only):

- **Open** (the tip is not an ancestor of the base tip): `mergeBase = git merge-base baseTip tip`;
  the changes are `git diff -M mergeBase tip`. Commits counted: `ahead`.
- **Merged** (the tip is an ancestor of the base tip, and differs from it): find the merge that
  brought it in. Take **only the oldest** commit `M` of `git rev-list --reverse --first-parent
  --ancestry-path tip..baseTip` (the first commit on the base's first-parent line that contains
  the tip). `M` brought the branch in only if it is a merge and its **first** parent does **not**
  contain the tip. Then the view is **that commit's** view (its first-parent diff, as the commit
  sheet already shows a merge). Otherwise — the tip sits on the base's own first-parent line: a
  fast-forward merge, or a fresh branch `main` has moved past — the view says "No changes of its
  own: merged with a fast-forward, or nothing committed yet", no diff. (Taking the first merge of
  the walk whose other parent contains the tip is wrong: a later side branch forked after the tip
  qualifies too, and the view would silently show another branch's merge.)
- **Even** (tip = base tip): "No changes: even with origin/main".

### Server (`git/compare.ts`, routes in `http/routes/gitGraph.ts`)

- `GET /api/projects/:name/git/compare?base=<hash>&head=<hash>` → `BranchChanges`:
  - `{ kind: "open", mergeBase, head, commits, files: CommitFile[], moreFiles }`
  - `{ kind: "merged", commit: <merge hash> }` — the client shows that commit's view
  - `{ kind: "none", reason: "even" | "no-own-commits" }`
  Both hashes checked (`isValidHash`) and resolved like `readCommit` does; an unknown one is 404.
- `GET …/git/compare/diff?base&head&path&from` → `CommitDiff` for one file of an open branch:
  `git diff --no-color --no-ext-diff -M <mergeBase> <head> -- <literal paths>`, through
  `parsePatch`. The server recomputes the merge base (it is cheap) rather than trusting one sent.
- **Line counts:** `CommitFile` gains optional `added`/`removed` (absent for a binary file), from
  `--numstat -z` beside `--name-status -z`, for both a commit (`readCommit`) and a branch. Optional,
  so an older peer's commit answer still parses.
- Shared types in `@mojito/shared` (`BranchChanges`); a `GitError` is a 409 like the other reads.
- Relay table: both GETs.

### Url (`lib/git/url.ts`)

- New `changes` flag (`?changes=1`): the highlighted branch's changes are open. Valid only with no
  `commit`. The ticket sheet links `gitHref(project, { ticket, changes: true })`.
- `file` (+ `from`) keeps its meaning — "this file" — but now means **scroll to it** in the open
  view instead of a page of its own. Jumping from the index **replaces** the entry (no history per
  file), so the open view is always **one** history entry, and `sheetNav`'s two-step close (diff
  over details over graph) goes away.
- **Closing** (✕, Escape, Back) goes back one entry when there is an in-app one, else replaces with
  the graph — `closeMove` without its diff case. Opened from the strip or a graph row, that is the
  graph; opened from the ticket sheet, it is the **board**, where the review started (the graph is
  one tap away from the strip, it was never visited). A cold link (index 0) replaces with the graph.
- A merged branch's Changes resolves to its merge commit: the page replaces `changes=1` with
  `commit=<merge>` (a replace, so closing lands where it would have).

### The scrolling diff view (`components/git/ChangesView.tsx`)

Used by `CommitSheet` (under the commit's message, author and refs) and by the branch view.

```
┌ RIC-648 · 3 commits · 12 files ─────────────────────── ✕ ┐
│ ┌ files ────────────┐ ┌──────────────────────────────────┐│
│ │ M api/routes.ts   │ │ ▾ M api/routes.ts        +4 −12  ││  ← sticky while its diff scrolls
│ │ D api/legacy.ts ◂ │ │   @@ -10,6 +10,4 @@ …           ││
│ │ M web/page.tsx    │ │ ▾ D api/legacy.ts          −80   ││
│ └───────────────────┘ └──────────────────────────────────┘│
└───────────────────────────────────────────────────────────┘
phone: the index is a "12 files ▾" menu at the top; one column.
```

- One section per file, in `--name-status` order: a sticky header (status letter in its token
  colour as today, `from → path`, `+a −r`) that toggles the section; the diff below it, rendered
  as `DiffView` renders today (its line tints, its own horizontal scroll).
- **Lazy:** a section fetches its diff when it nears the viewport (an `IntersectionObserver`, as
  the graph's `Sentinel`), through `useDiff` (commit) or a new `useBranchDiff` (branch), keys under
  `gitKeys`. A section never fetched has a placeholder of a fixed height so jumping is stable.
- **Large diffs:** a file whose `added + removed` is over a threshold (builder's call, ~400 lines),
  a deleted file, and a binary one start collapsed with a one-line reason; a tap opens it.
- **Index:** beside the diffs when the sheet's own width allows it (a container query on the
  sheet, so the `xl` beside panel and the centred dialog decide for themselves), a menu at the top
  otherwise. The file currently at the top of the scroll is marked `aria-current`. A pick scrolls
  its section to the top (under the sticky header) and replaces the url's `file`.
- Opening with `file` set scrolls to it once its placeholder is laid out.
- Truncated (`MAX_PATCH`) and binary say so in the section, as today. `moreFiles` says "…and N
  more" at the end.

### Entry points

- **The strip** under the git page's header (`highlightSummary`): a "Changes" button when the
  highlight has a base and the tip differs from it — with a ticket, or the checkout's own branch.
- **The ticket sheet:** a "Changes" link beside Git (the same `gitHref` plus `changes`). Both
  links — Git too, which today always opens this instance — target **the host of the ticket's
  session** in `cardSession`'s order: live here → here, live on a peer → that peer (`host`), else
  here. A ticket worked on a peer has its branch only in the peer's checkout. An ended session on a
  peer is unknown to this client, so that case opens here (the strip then says what it finds).

### The branch view's header

The branch name, `N commits · M files` (open), and the base it is measured against ("against
origin/main from <short merge base>"). No message or author block: those are the commits'.

## Left to the builder

- The collapse threshold, the placeholder height, the scroll-spy rule for "current file".
- Whether `ChangesView` absorbs `DiffView` or wraps it.
- How the branch view shares the commit sheet's container (one sheet component with two bodies is
  the expected shape).
- Test split: `compare.ts` against real git in a temp dir (as `graph.integration.test.ts`), the url
  codec and the merged-commit rule as pure tests, routes with an injected reader.
