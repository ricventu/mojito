# A desktop board

Step 1 of the desktop pass that followed the Impeccable critique of 2026-12-02
(`apps/web/.impeccable/critique/`, 24/40): "on desktop it doesn't look optimized, spaces are cramped as
if it were built for mobile".

## Why

The board is the phone layout centred and capped: `max-w-6xl` (`Board.tsx`, `Toolbar.tsx`) gives the
same 1120px column at 1024, 1440 and 1920 — 42% of a 1920 screen is empty. Inside it every project
stacks its own 3-column kanban whose columns stretch to the tallest one (Factorybook: 12 Todo cards
beside ~1150px of empty In Progress and In Review), and live sessions come after the kanban and the
Backlog, ~1.5 screens down. The desktop page is 4999px tall against 6679px on a phone: five times the
width buys a quarter less scrolling. The question a desktop visit asks — what needs me, across
projects — is answered worst on the biggest screen.

## Decided with the human

- The 42-64rem band shows the list (no desk without the rail).
- **Cross-project board** on wide screens: status columns spanning the width, projects as groups
  inside each column.
- Project actions live in a **Projects rail** on the left, once per project (not repeated per column).
- A **Sessions** column on the widest layout holds **every live session** of this instance (ticket
  and free), the "what is running now" view; a ticket's session also stays on its card.
- The **phone is unchanged**: the per-project list, project headers with their actions.

## Approaches

1. **Cross-project columns + Projects rail + Sessions column** (chosen).
2. Keep per-project kanban, drop the cap, collapse empty columns to a rail, cap Todo, sessions beside
   each project: cheaper, but the page stays a stack of projects and "what needs me" still needs a
   scroll through all of them.
3. A split workspace (board left, terminal right): the biggest change, touches routing; left for later.

## Design

### Layouts (by the board column's width, a container query; both rendered, CSS picks one)

| Board column width | Layout |
|---|---|
| < 64rem | **List** — today's phone list per project (ProjectSection without its kanban). |
| ≥ 64rem (`@5xl`) | **Desk** — Projects rail · Todo · In Progress · In Review; then Sessions and Backlog below. |
| ≥ 80rem (`@7xl`) | **Desk + Sessions** — the Sessions list becomes a fourth column on the right. |

64rem is a 1056px window without the sidebar, ~1344px with it pinned (a 1440/1512 laptop with the
sidebar pinned gets the desk); 80rem is ~1312px without, ~1600px with. The per-project kanban
(`kanbanColumns`, `@2xl`) goes: between 42 and 64rem the list is the better read than three 220px
columns. The page cap rises from `max-w-6xl` to `max-w-[120rem]` (no endless lines on an ultrawide),
toolbar likewise, so the toolbar's edges stay over the board's.

### Status columns

- **Todo · In Progress · In Review**, left to right: workflow order, as the old kanban and Linear
  (decided with the human over "In Review first"). An **Other** column only when a ticket has a
  custom status (its card keeps the status badge, as today). A status filter keeps only its columns.
- Each column: a header (status pill colours as today: violet In Review, blue In Progress, neutral
  Todo, and the count), then one **group per project** that has tickets in it, in `byProjectName`
  order (stable: rows never jump when another project changes). A group: the project name (small,
  muted) and its cards, in today's order (priority, then number). A project with nothing in a
  column has no group there; an empty column says "Nothing in review" etc. and takes half a
  column's width (it keeps its place: the columns read as one workflow).
- Columns do not stretch to each other's height (`items-start`): a short column ends where its cards
  end.
- **Todo cap**: a Todo group shows its first 5 cards and "Show N more" (local state per project, kept
  while on the board). No cap while a search, priority, label or `live` filter narrows the board — a
  filter must never hide a match.
- Cards are the same `TicketCard` (session pill, host with peers, Done on In Review, priority mark).

### Projects rail (`nav aria-label="Projects"`, 14rem, sticky under the toolbar, scrolls on its own)

- One line per mapped project, `byProjectName`: the name — a button that toggles that project in the
  board's project filter (url, as the filter sheet; selected ones are highlighted, and with any
  selected the rest are dimmed) — an amber dot when one of its sessions waits on the human, and its
  counts **Todo · In Progress · In Review** as small pills in the status pills' tints, a zero left
  out (`aria-label` "5 to do, 1 in progress, 2 in review"). Counts are before filters, so the rail is
  a stable map. The toolbar's height is published as `--board-toolbar` (a `ResizeObserver` in
  `Toolbar`: filters and favourites wrap), which is where the sticky rail and Sessions stop.
- Actions per row lie over the counts, on the row's own fill with a short fade, on hover, on
  keyboard focus inside the row (transparent at rest but still in the tab order) and while the row's
  menu is open; on a coarse pointer they sit on a line of their own, always shown: **Pull**, **Push**,
  **Clean** (with its worktree badge) and a **⋯** menu: New ticket, New session, Git graph, Docs,
  then the project's commands and Manage commands. One line per project was chosen over a second
  line for the actions: rows without counts left uneven gaps. The run sheet, the git-session
  hand-off and every toast are today's.
- Foot: "Add project" (to Settings). General has no row: it has no tickets and no project actions;
  its sessions are in the Sessions list, and the toolbar's New session covers a free one.

### Sessions

- **Every live session of this instance**, ticket and free, **under its project** (`byProject`:
  board order, General last; the project is the heading, as the columns' groups), newest `createdAt`
  first — immutable keys only, as the sidebar: a row never moves when its state changes. Grouping
  by state (Waiting → Running → Idle) was tried and dropped on the human's word: a session jumped
  between groups and had to be searched for every time; and with the project only in a row's grey
  second line, which project a session belonged to did not read at a glance.
- A row: state dot (its label for assistive tech and as the tooltip), the ticket id (or the session
  name, as `sessionName`), then the ticket's title (else the start time, `startedLabel`); a waiting
  one is tinted and carries its alert. The row is a `<Link>` to the terminal.
- **Ended** (loose ones only — an ended ticket session already shows on its card): a group at the
  foot with "Remove all" (two taps), as today's (`EndedSessions`, shared with the list), under
  project headings too (`groupByProject`); its rows are
  `LooseSessionRow`'s `compact` form (time under the name, icon-only Resume and Remove): in 20rem the
  labelled buttons left the name three letters.
- Peers: this instance's sessions only, as the board is local; a peer's ticket session keeps
  showing on its card (RIC-617).
- Below 80rem the same list sits **under the columns**, full width, before the Backlog.
- Filters: `live=1` changes nothing here (it is all live); a project filter keeps those projects'
  sessions (General's dropped); a search matches as `filterBoard` does; a status, priority or label
  filter hides the list (sessions have none), as it hides loose rows today.

### Backlog

A closed group under everything, "Backlog (N)" across projects, opened by the same rule as today
(`backlogOpen`: a Backlog status, priority, label, `q` or `live` filter); inside, project groups with
their cards in an auto-fill grid (`minmax(16rem, 1fr)`).

### What stays

TaskStrip and banners at the top, full width. Toolbar, filter sheet, favourites, ticket sheet, quick
Done, the waiting pill. The phone, all of it.

## Code

- `lib/board.ts` (pure, tested): `deskColumns(sections, statusFilter)` → `{status, count, groups:
  {project, tickets}[]}[]`; `railRows(projects, tickets, sessions)` → counts and waiting per project
  (before filters); `sessionQueue(sections, sessions, filters)` → `{live, ended}`; `byProject(sessions)`;
  `TODO_CAP`, `capsTodo(filters)`. `kanbanColumns` and its tests go.
- `components/board`: `Desk.tsx` (rail + columns + sessions + backlog), `ProjectRail.tsx` (a row
  component holds the run sheet, as `ProjectSection` does), `SessionQueue.tsx`, `EndedSessions.tsx`,
  `BoardTicketCard.tsx` (a card with its session, the list's and the desk's); `ProjectSection` keeps
  the list layout only (`@5xl:hidden` on the list wrapper, `hidden @5xl:grid` on the desk).
- The ticket title gets `text-pretty` (no word alone on a title's last line).
- No server change.

## Not in this step

Ticket inspector instead of the modal, inline filter chips, the hotkeys, the other pages' widths,
the phone's header icons — later steps of the same pass.
