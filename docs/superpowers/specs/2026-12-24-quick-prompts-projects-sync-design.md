# Quick prompts: add from the terminal, a phone menu, projects and sync (RIC-671)

Status: draft, waiting for approval. Changes the quick prompts of `2026-12-17-quick-prompts-design.md` (RIC-660).

## Why

Three things are in the way of using quick prompts (the ticket):

- **Adding one means retyping it.** The text worth keeping is usually the one just written in the session.
- **On a phone the menu is hard to hit**: small rows in a small dropdown.
- **One flat list for everything.** Prompts are wanted for all projects and for a single project, as the
  commands have them. They should also be the same on every machine without entering them twice.

## Goals

- From an open session, what is typed becomes a quick prompt in a few taps.
- On a touch screen, a prompt is easy to read and to pick with a thumb.
- A session lists its project's prompts and the general ones.
- A prompt added, edited or deleted on one node is so on every node, with nothing to press.

## Non-goals

Sync buttons, per-node status or a conflict screen (automatic sync was chosen instead); names or icons on a
prompt; "Write with AI"; sending on tap; placeholders; a search in the menu; a history of old versions.

What would make this a failure even if it works: a prompt sent without the human pressing ⏎; one lost because
two machines met; prompts deleted on every node by unmapping a project on one.

## Approaches

1. **A list of its own, sharing the commands' manual sync** (chips, Sync buttons). Nothing changes on another
   machine unseen; more controls, and every change is an extra step. This was the recommendation.
2. **Quick prompts as a kind of command.** One list, but name, icon, model and effort mean nothing for them, and
   an older node would offer them as commands that start sessions.
3. **Automatic sync, latest edit wins, as the touch keys** (picked by the human, 2026-12-24). Nothing to press.
   Accepted with it: a delete or a bad edit spreads by itself, and of two edits of one prompt made apart the
   older is lost.

## What it does

### Prompts and projects

- A prompt is its text, plus **All projects** (with an optional "Skip on" list) or **one project**: the
  commands' model. Today's prompts become All projects ones.
- A session offers its project's prompts first, then the general ones not skipped there. A General session has
  no project: the general ones only. The project is matched by name, so it works for a peer's session too.
- The text rules stay: trimmed, 1 to 4000 characters, no NUL. At most 100 prompts, checked when adding by
  hand only: a sync never drops one for the cap.
- Adding or changing a prompt to a text already there is refused when both are for the same project, or when one of
  the two is general (whatever it skips: "Skip on" differs per node). The same text in two different projects is fine.

### The menu in a session

- **Touch screen**: a bottom sheet, full width, up to 85% of the height, scrolling inside. Rows at least 56px
  tall, 16px text, up to three lines, a line between rows. Add and Manage stay fixed at its foot.
- **Fine pointer**: the dropdown as it is, with the same groups and the same two entries.
- Headings (the project's name, "All projects") show only when both groups have prompts.

```
┌──────────────────────────────┐
│ Quick prompts              ✕ │
│ MOJITO                       │
│  Update CLAUDE.md too        │
│ ──────────────────────────── │
│  Run pnpm test && typecheck  │
│ ALL PROJECTS                 │
│  /impeccable audit           │
│ ──────────────────────────── │
│  Commit, then push           │
├──────────────────────────────┤
│ [ + Add ]        [ Manage ]  │
└──────────────────────────────┘
```

- A pick does what it does today: inserted, never sent; into the Compose draft when that is open. The focus
  afterwards too: Compose if open, else the terminal on a fine pointer only.

### Add from the terminal

- **Add** is always there (today only an empty list links to Settings). It opens the prompt's form over the
  terminal, which keeps its size, with the text filled in:
  1. the Compose draft, when Compose is open and not blank;
  2. else what is typed in claude's input box;
  3. else nothing.
- The form is for reviewing: text, project (All projects to start with, this session's project one pick away),
  Skip on, Save. Saving or cancelling leaves the draft and claude's input as they were.
- claude's input can only be read off the screen: the box between its two rules, after `❯`. Wrapped rows are
  joined as Copy's Screen does. Dim text is claude's own suggestion, not the human's: it counts as empty. No box
  on screen (a question, a menu) is empty too.
- claude shows a long paste as `[Pasted text #1 +12 lines]` and an image as `[Image #1]`: the text behind them is
  not on screen. The form then says so ("claude hides a long paste: paste that part here"), and Save stays allowed.
  A prompt taller than claude's box is the same case: the part on screen is filled in, with a warning that it is cut.

### Settings → Quick prompts

- Grouped as the commands: All projects, then each project by name. A row shows the text (two lines) and "Not
  on …"; tapping it opens the same form, with Delete (two taps, `confirmTap`, as it deletes on every node).
  ↑ ↓ reorder within a group. This replaces the fields edited in place.
- With peers, one line says the prompts are shared with the other machines.
- A project this node does not map keeps its group, marked "not on this machine".

### Sync

- Nodes exchange prompts over the peer links, as the touch keys: on connecting and on every change. An offline
  node catches up when it is back. What a node adopts it announces, so it reaches nodes linked only through it.
- **Per prompt, the latest edit wins**; text and project are what is synced. Two different prompts changed on two
  nodes both survive. A delete is an edit too: it is remembered with its date, so a node that was offline does not
  bring the prompt back, and an edit made after the delete does.
- **Each node keeps its own** order and "Skip on" (it names that node's projects). A prompt arriving goes last in
  its group, with the sender's "Skip on" limited to the projects mapped here.
- **The first time** the nodes' lists are joined: every prompt of each ends up on both. The same text on both is
  one prompt.
- An older Mojito neither gives nor takes prompts until it is updated.
- **A project renamed** on a node takes its prompts along, as commands (an edit, so it syncs). **A project
  removed** from a node only leaves "Skip on"; its prompts stay. This differs from the commands on purpose:
  deleting them would delete them on nodes that still have the project.

## How (calls made for the builder)

- `QuickPrompt { id, text, project: string | null, excluded: string[], editedAt }`, and deleted ones
  `{ id, deletedAt }`, kept for good (a few bytes each).
- **Ids** are random (`qp-<hex>`), and an edit keeps the id. Only today's stored strings get one made from their text,
  with the oldest possible date: the same string on two nodes is then one prompt, and any real edit or delete wins over
  it. An id made from the text for new prompts too was refused: the same text added to two projects on two nodes, or
  added again after the first was edited, would have overwritten one with the other.
- **Dates** are the server's, never the client's, and always later than the one the node holds for that id
  (a peer's clock may run ahead). A change of `excluded` or of the order alone is no edit. Clock skew decides two
  edits seconds apart; accepted, as for the touch keys. Equal dates with different contents resolve the same way on
  both nodes (a delete first, then by comparing the content), so nodes always converge.
- **Twins**, the same text for the same project under two ids, arise when both nodes add it while apart. The merge
  keeps both and only the later edited is listed (then by id), the same on every node; editing or deleting it deletes
  the others, so none comes back. A general prompt and a project's with the same text are no twins: Settings lists
  both, a session shows the project's one.
- **Storage**: a new settings key holding the list and the deletes. The old `quickPrompts` key is read only while the
  new one is absent, and left in place. Read leniently, entry by entry, as today.
- **Writes are one prompt at a time** (add, edit, delete, move), not the whole list: a page's stale list must
  not delete a prompt that has just arrived from a peer. Their own routes (`/api/quick-prompts…`), and they leave
  `/api/settings`: a page still on the old build then shows its "Loading…" instead of failing on the new shape.
  A new event, `quickPrompts.changed`, tells pages and peer links to re-read.
- **The peer link** reads the peer's `GET` (which carries the deletes) best effort: a 404 or a failure neither logs nor
  takes the peer offline. The merge is one pure function in `packages/shared`, safe to repeat. No relay route is
  needed: the browser only ever edits its own node.
- **The form** is one component for the terminal and Settings; `skipOptions` and `byProjectName` are the
  commands'. The project list is this node's, plus the prompt's or the session's project when not mapped here.
- **Reading claude's input** is a pure function over the xterm buffer, beside `bufferText`, sharing its row joining.
  To check on a real claude before relying on it: the prompt character, the dim suggestion, several lines, a wrapped
  line, a prompt taller than the box, bash mode (`!`).

## Tests

Pure and unit-tested: the merge (idempotent, same result in either order, delete against edit, ties, first join), the
lenient read and the conversion of old strings, what a session lists, the refusals, twins, the input reader on captured
screens. Server: the routes, dates, project rename and removal, two linked nodes converging. The two menus and the
form are checked by hand in a browser at phone and desktop widths.

## Left to the builder

Exact route shapes, wording, spacing, and how the shared row joining is factored out.
