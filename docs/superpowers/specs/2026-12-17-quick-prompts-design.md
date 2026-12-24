# Quick prompts (RIC-660)

Approved 2026-12-17. The list, its menu and "each node its own list" were changed by RIC-671:
`2026-12-24-quick-prompts-projects-sync-design.md`.

## Why

The same phrases and slash commands get typed into running sessions over and over, and on a phone
each one is slow. A button in the open session lists pieces of prompt the human configured; a tap
inserts one.

Not to be confused with **commands** (RIC-581), which start a *new* session in a project. A quick
prompt goes into the session on screen.

## What it does

- **The button** (lightning icon, "Quick prompts"): on a desktop in the session's header, before
  Notes; on a touch screen in the key row under the terminal, right after Compose. Exactly one of the
  two shows (`pointer-coarse`, as the key row itself). Claude sessions only: not in a shell, not on the
  ended terminal.
- **The menu** lists the prompts in the human's order, two lines each, then "Manage quick prompts"
  (Settings). Empty, it says so and the link reads "Add a quick prompt".
- **A tap inserts, never sends.** The text goes in through xterm's paste (several lines stay one
  prompt) followed by a space, so pieces chain; ⏎ is the human's. With the Compose field open it goes
  into that draft at the caret, spaced from what is around it.
- **A prompt is its text alone**: no name, no icon. Trimmed, 1 to 4000 characters, unique, at most 100.
- **Settings → Quick prompts**: add, edit in place, reorder, delete. The list ships empty.
- **One list per Mojito**, for every project and every device using it, and for a peer's session shown
  here (the insertion is the browser's).

## Non-goals

Sending on tap (a per-prompt switch was considered and refused), per-project prompts, syncing the list
between nodes, placeholders, reading the slash commands claude has installed.

## Verified

A slash command that arrives by bracketed paste runs like a typed one (claude on the box, 2026-12-17:
`/context` pasted, then Enter).

## Approaches

1. **A list of texts in the settings, inserted by the browser** (picked). Same storage, write queue and
   live update as the favourites; peers work with no relay change.
2. **An "insert" kind of command.** One Settings card, but a command's model, effort, worktree, project
   and sync mean nothing here, and every place that runs commands would have to leave these out.
3. **A server endpoint that types into tmux.** Works with no terminal open, which nobody asked for, and
   needs a new relay route.

## Left to the builder

- The stored list is read leniently, entry by entry: served empty for one bad entry, the next write
  would wipe the others.
- Opening on a tap, not on touch-down: the key row is swiped, and Radix's trigger opens on pointerdown.
- Focus after a pick: the Compose field if open, else the terminal on a fine pointer only (on touch it
  would raise the keyboard).
- The terminal cannot say what is already typed, so a piece inserted there gets no space before it.
