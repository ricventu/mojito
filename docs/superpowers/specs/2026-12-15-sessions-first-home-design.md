# Sessions first: a clearer Home and terminal page

## Why

The human: "complete UI review, something doesn't convince me, it seems confusing". What they do when
they open Mojito: "if there are active sessions, I open those to check their state or carry on;
second, or with no sessions, I look at the active tickets".

The board is built the other way round. Seen on the Mac with real data (2026-12-15): 5 live sessions,
none with a ticket card, squeezed above three columns of which two were empty.

- **"Idle" hides a session waiting for an answer.** One read Idle while its terminal ended with
  "Which one do you want?".
- **Things appear twice.** Every live session is in the sidebar and in the Sessions strip; the New
  ticket / New session pair is in the sidebar and in the toolbar.
- **Project names are everywhere**: sidebar groups, rail, column groups, ended groups, session rows.
  2 of the rail's 9 projects had open tickets.
- **Old work buries current work**: 45 ended sessions, always expanded. On the narrow list one
  project's 17 came before the projects with running sessions.
- **The loudest colours say the least**: teal bands and two lime buttons against a small "Running".
- **Navigation is scattered**: Services and Schedules are unlabelled icons in the sidebar and items in
  ⋮, Settings is only in ⋮, the terminal header has five unlabelled icons.

## Goals

- Opening Mojito answers "what is each session doing, and which one is waiting for me?" without
  opening a terminal, on the desktop and on the phone.
- Active tickets come right after, or first when nothing is running.
- On any one page, each action appears once, and every page is reached by its name.

## Non-goals

- No change to launching, Resume, peers' relay, Git graph, Docs, Services, Schedules or Settings
  beyond the shared top bar. The ticket sheet, filter sheet and creation sheets stay as they are.
- No terminal preview on Home. No reply to a session from Home.
- No new colours, typefaces or animation.

## Anti-goals

- Rows that move when a session changes state. The human rejected ordering and grouping by state:
  order comes from creation time only.
- Amber for every finished session. Amber stays for a session that is blocked.
- Anything revealed only on hover.

## Approaches

- **A. Home is the sessions, then the tickets (picked by the human)**, keeping the three status
  columns on the desktop at their request. Cost: the Projects rail goes.
- B. The sidebar as the only session list, with richer rows; the board keeps only tickets. The
  smallest change, but cramped, and a phone would still open on tickets.
- C. A split view, sessions left and the open terminal right. The most work; the phone gains little.

Also picked from mockups: sessions as **rows**, not cards; the terminal's sidebar grouped **by
project**, not one flat list. The mockups are `home-v1.html` and `terminal-v1.html` under
`.superpowers/brainstorm/` (git-ignored, on the Mac): this document wins where they differ.

## Design

### 1. Claude's closing message, and the state words

- The Stop hook's body carries `last_assistant_message` (captured from a real run on 2.1.347); the
  hook already posts the whole body, so sessions running today need no relaunch.
- The server keeps its **end**: markdown reduced to plain text, whitespace collapsed, the last 300
  characters cut at a word with a leading `…`. The end, because a question closes a message: cut at
  the start, the mockup lost it.
- `SessionMeta.lastMessage: string | null`, optional for older peers; column `last_message`
  (migration 010). Written on Stop, also when background agents keep the session running. It stays
  while the session works, and is cleared by a SessionStart with source `clear` and by a fresh launch;
  Resume keeps it. A change emits `session.updated`.
- A peer's message arrives in its snapshot. All instances share one token that already opens every
  terminal, so this exposes nothing new.
- AskUserQuestion: the alert becomes the first question's text, when the PreToolUse body carries it,
  else today's "claude is asking you a question". Capture a real run first, the whole order of events
  and not only that body: a PermissionRequest or Notification that follows must not replace a question
  still waiting with its generic text.
- Words, from one look-up (today there are two, `StateBadge` and `lib/sessionDot.ts`: they merge, and
  the palette follows): `running` **Working**, `idle` **Your turn**,
  `needs-input` **Needs you**, `starting` Starting; ended ones as today. Working is emerald, Your turn
  the foreground colour, Needs you the amber fill. A shell has no turns: it reads "Shell", muted.

### 2. Home (`/`)

```
Mojito   Home  Services  Schedules  Settings              [New ticket] [New session]

Sessions 5
● Frontend-design skill                      Mojito                  Working
  (its last message, muted)                  this machine
● Landing page versione a pagamento          Factorybook             Your turn
  …either way. Which one do you want?        this machine            since 09:16
› 45 ended sessions

Tickets 25                                             [Search] [Filter]
[All projects] Factorybook 13  Weflo 12  7 with nothing open
Todo 22              In Progress 1        In Review 2
Factorybook          Factorybook          Factorybook
  cards                cards                cards
› 71 in the backlog
```

**Sessions.** Every live session, this instance's and online peers', ticket ones included.
- A project's sessions together, alphabetical with General last; newest `createdAt` first inside,
  across machines (changed 2026-12-15, after use: by date alone one project's rows were scattered). Filters and search never touch this list.
- A row is one link to the terminal. It holds a state dot; the name (`sessionName`, or the ticket id in
  mono and its title); the message, two lines at most; the project; the machine (with peers only: the
  peer's name, or "this machine"); the state word, and "since <time>" from `lastEventAt` for Your turn
  and Needs you.
- The message is muted while Working. A Needs you row shows its alert instead and has an amber border.
- With no live session: "No sessions running.", one line, so the tickets are what one sees.
- An offline peer adds one muted line: "ai-tonic is offline, its sessions are not shown."
- "N ended sessions" starts closed. Open, it lists the same rows as the current board's Ended group, of
  any date: this instance's ended sessions, without those whose ticket has a card here (their Resume
  is in the ticket's sheet). Under their projects, newest first in each, five then "Show N
  more" (changed 2026-12-15, after use:
  as one list by date nothing could be found), with time, Resume, Remove (3 s Undo) and Remove
  all (two taps), which deletes every one, its count in the second tap.

**Tickets.**
- Search, Filter and the favourites sit in the section's heading. The url stays the only filter state.
- A line of names replaces the rail: All projects, each project with active tickets and its count
  (Todo, In Progress, In Review and custom statuses; Backlog excluded), then "N with nothing open", a
  menu of the others ending in Add project. A click shows only that project; a click on the lit one,
  or All projects, clears it. Several projects can still be picked in the filter sheet: all are lit.
- With exactly one project picked, its actions appear on that line, labelled: Git graph, Docs, Pull,
  Push, Commands (a menu, Clean with its worktree count first, Manage commands last). New ticket and
  New session then open with that project preselected.
- From `@5xl` the three status columns as today: project groups inside, cap of 5 and "Show N more",
  an empty column at half width, "Other" only for a custom status. A group's heading is its name in
  semibold, 24px above it, no band; with one project picked it is dropped.
- Below `@5xl` one list: In Review, In Progress, Todo, project groups inside each, the status on the card.
- A card shows its session's state word at the top right, without the machine. A ticket being worked
  on therefore appears as a session and as a card: accepted with the columns.
- The created-ticket strip sits above the names line. Backlog starts closed, opening by today's rule.

### 3. One top bar

- Home, Services, Schedules, Settings, Git graph and Docs share it: "Mojito", the four page names with
  the current one marked, New ticket (the bar's one lime button), New session.
- With peers "Mojito" is followed by this machine's name, muted, and opens a menu of the other
  machines (offline ones disabled), each opening that machine's own client as the band's ↗ does.
- Off Home, the amber "N waiting" pill stays in the bar and opens the longest waiting session.
- A page's own controls (Reload, New schedule, Back, the branch strip) stay in its own header row.
- Below `sm`: "Mojito", the waiting pill (off Home) and a Menu with the pages and, off Home, the two New
  actions. On Home those two stay in the bottom bar. Git graph and Docs drop the top bar there, having
  their own header with Back: that header gets the waiting pill and the same Menu, so both New actions
  stay reachable from every page.
- The shortcuts list stays under `?` and becomes an item of the palette, since the ⋮ menu goes.

### 4. The terminal page

- It has no top bar: its header is Home, the title, project and machine, the state word, then Notes
  (with its count), Git graph and Docs, labelled.
- **The sidebar exists only here**, from 1024px, 18rem. Groups by project, alphabetical, General last,
  a project named once whichever machine runs it; newest first inside. A row: dot, name, machine (with
  peers), state word. No id suffix, no machine bands. Picking a row replaces the history entry.
- New ticket and New session sit at its foot. Hide closes it, the choice kept per device; the header
  then gains a Sessions button and the two New actions.
- Below 1024px there is no sidebar: Home is the list. The header keeps Notes and a More menu with Git
  graph, Docs and the two New actions. Home has an amber dot when another session needs the human.
- The accessory bar, composer, notes panel and the ended panel stay as they are.

### What goes

`ProjectRail`, `ProjectSection`, `LooseSessionRow`'s live form, the sidebar's overlay, pin and host
bands, the toolbar's ⋮ menu, `NewActions`, the `group` colour tokens. Their logic in `lib` goes with
its tests where nothing else uses it.

### Earlier decisions this reverses

- The sidebar on every page, pinned by default, with both New actions in it.
- The teal project bands (RIC-649): the groups keep the gap and semibold name that came first.
- "No instance menu": the bands that carried the link to a peer's own client are gone.
- The phone's one section per project.

## Constraints

- `DESIGN.md` holds: neutral greys, lime for the human's action, 12/14/16px, flat surfaces, 4.5:1 in
  both themes, 40px touch targets, safe-area insets. It and `CLAUDE.md` are updated with the code.
- Older peers send no `lastMessage`: the row has no message line.
- Home's eager chunk still carries no zod. Pure logic lives in `lib` and is tested in node.
- `j`/`k` move over the session rows, then the cards.

## Done when

- Unit tests cover the message's end (a question kept, markdown, short, empty), the hook mapping, the
  session order across machines, the project line and the grouping. `pnpm test && pnpm typecheck` pass.
- Checked in a browser at 375, 1024 and 1512px in both themes: with no sessions, with many, with an
  offline peer, with one project picked and with long project names. Nothing overlaps.

## Left to the builder

Component names and file split, the exact plain-text reduction, the order of the steps. Each step
should leave the app usable.

## Calls made here, for the human to check

1. The sidebar only on the terminal page (proposed with the mockup, not answered).
2. The machine menu on "Mojito".
3. While a session works, its row keeps its previous message, muted.
4. Filters and search act on tickets only.
