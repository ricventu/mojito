# Pick any branch on the git graph

Date: 2026-12-11. Status: approved 2026-12-11. Reviewed by a builder check (six points, settled below).

## Intent

The branch Changes view (spec `2026-12-10-branch-changes-design.md`) is reachable only for a ticket's
branch (`?ticket=`, its id in the branch name) and for the branch checked out in the project's folder.
A branch with no ticket id — a colleague's, a spike, a branch made by hand — has no way in. This adds
one: the branch name in the strip under the git page's header becomes a menu of every branch; picking
one highlights it, with its ahead/behind against its base and its Changes, exactly as a ticket's
branch is today.

## Goals

- Any local or `origin/` branch can be the highlighted branch, from the git page itself, in one tap
  on the strip plus one pick.
- The pick is in the url (`?branch=<name>`): a link to it works, Back returns to the previous pick.
- Everything a highlight already drives follows the pick unchanged: the chain drawn in the graph, the
  dimmed rows, the chip highlight, the strip text, the Changes button and view, the first-load scroll
  to the tip.
- Phone complete: the menu is one tap target the strip's width, not a 20px chip.

## Non-goals

- **No tappable ref chips** in the rows (option 3, not chosen): each row is one link to its commit, and a
  link inside it is invalid and ambiguous on a phone.
- **No branch list in the commit sheet** (option 2, not chosen).
- **No base picker.** The base stays `defaultBase` (`origin/HEAD`'s target, else `origin/main`, …,
  never the branch itself, never a tag). Comparing two arbitrary refs stays a non-goal.
- No tags in the menu. No remotes other than `origin` (the graph reads only `refs/remotes/origin`).
- No search field in the menu: the projects carry 6–26 branches; the menu scrolls.

## Anti-goals

- A `branch=` that silently highlights something else: a name the repo lacks says so ("No branch
  <name>"), as a ticket with no branch does; an older peer that ignores `branch=` must not pass its
  checkout off as the pick.
- A branch name reaching git as an argument. It is only ever matched against the refs already listed;
  git is given the hash.

## Approaches considered

1. **A menu on the strip's branch name** — chosen by the human. One obvious control, phone-sized,
   rows untouched, Back works through the url.
2. A "Show changes" per branch in the commit sheet — two taps, and only found by opening a commit
   that carries a label.
3. Tappable ref chips — the row would stop being one link, the chips stay small to tap; most work,
   worst on a phone.

## Design

**Server.** `GET /api/projects/:name/git/graph` takes `branch` beside `ticket`.
- Shape check before git (`isValidBranchName` in `@mojito/shared`, 400 "invalid branch" otherwise):
  1–255 characters, none of them a control character, space, `~ ^ : ? * [ \`, not starting with `-`
  or `/`. Both `ticket` and `branch` sent → 400 ("ticket and branch are exclusive").
- `readGraph(cwd, {skip, ticket, branch}, run)`: `readHighlight` picks the branch as
  - `branch` → the non-tag ref whose name equals it exactly (`main`, `origin/feature-x`); none → no
    highlight. Only that ref: `feature-x` and `origin/feature-x` are two picks with their own counts and
    chains (a local branch ahead of its push is worth seeing). A local branch literally named like a
    remote one (`origin/x`) wins, as local wins in `findTicketBranch`;
  - else `ticket` → `findTicketBranch`, as today;
  - else the checkout, as today.
  Then `defaultBase` and the counts as today.
- The first page also carries `branches: GraphBranch[]` (`{name, kind: "local" | "remote", worktree?, checkedOut?}`,
  new in shared, optional in `GitGraphPage` — an older peer sends none): every local branch, then every
  `origin/` branch, each group by most recent committer date. Read from the ref entries already loaded
  (`worktree` comes from `markWorktrees`, which already runs), no extra git call. Absent on later pages.
  Reload and Pull/Push reset the graph query, so they re-read the list too.
- The route is already on the peer relay table; the query passes through.

**Web.**
- `lib/git/url.ts`: `GitView.branch: string | null`, validated by `isValidBranchName`. `ticket` and
  `branch` are exclusive: a url carrying both keeps `ticket` (the entry points write `ticket`).
  `gitHref` writes it; every place that threads `ticket` through an href (the page, `CommitSheet`, its
  bodies, `ChangesView`) threads `branch` with it.
- `useGitGraph(host, project, ticket, branch)` and `gitKeys.graph(host, project, ticket, branch)`.
- The strip: the branch name becomes a `DropdownMenu` trigger (`▾`), the rest of the line as today.
  ```
  ricventu/landing-buyer-clarity ▾ · 3 ahead · 12 behind origin/main   [Changes]
  ```
  The menu: "Checked out: <name>" first (or "Checked out" alone when detached) — it clears the pick —
  then a "Local" group, then an "On origin" group of the `origin/` branches; the current one checked; a
  branch in a worktree marked as the graph's chips mark it. The groups scroll inside the menu
  (`max-h` of the viewport). No branches in the answer (an older peer, an empty repo) → the name is
  plain text, as today.
- The strip shows whenever the menu has something to offer, even with no highlight (detached HEAD, no
  ticket): then the trigger reads "Pick a branch".
- A pick **pushes** `gitHref(project, {host, branch})`: ticket, commit, Changes and file are dropped
  (the open sheet showed the previous branch). Picking the checkout pushes `gitHref(project, {host})`.
  The page's first-load scroll to the tip runs for a branch pick as for a ticket.
- Strip text (`highlightSummary`): a pick counts as named, like a ticket — "merged into <base>" when
  ahead is 0 and the tips differ; "No branch <name>" when the answer has no highlight; and when the
  answer's `highlight.branch` differs from the requested one (an older peer ignored `branch=`), the
  same "No branch <name>", never the checkout's line. A pick that is its base's **twin** (local `main`
  against `origin/main`: the same name once `origin/` is dropped) never says "merged": it reads
  "N ahead · M behind" or "even with", the honest answer for a local copy of the base. `defaultBase`
  is unchanged; picking `origin/main` itself gets the next candidate (often local `main`) as base.
- A stale pick ("No branch <name>") keeps the menu, so the reader can leave it.

## Constraints

- The git page's state stays the url; `gitKeys` stay outside `qk`; the graph stays a snapshot (a pick is
  a new query, like a new ticket).
- Copy is English. Only Tailwind utilities and the existing shadcn `DropdownMenu`; lucide icons.
- Server reads stay read-only, through `readGit`.

## Left to the builder

- Naming of the helper that resolves a branch by name, and whether `findTicketBranch`'s file grows it or a
  sibling holds it.
- How the menu marks a worktree branch and the checked-out one, within the chips' existing vocabulary.
- Whether `ticket`/`branch` travel as two fields or one small object through `CommitSheet` and
  `ChangesView`.
- Tests: the url codec, `isValidBranchName`, `readHighlight`'s branch pick (exact match, remote name,
  missing name, tag name refused), the `branches` order, the route's 400s, `highlightSummary`'s new cases
  (the twin, the older peer's mismatch).
- `isValidBranchName` stays a shape check (it need not reject every name git forbids, `..`, `@{`,
  `.lock`): the name only ever meets the listed refs, never git.
- `CLAUDE.md`'s git graph paragraphs updated to name `branch`.
