# Home by project

Date: 2026-12-23. Size: a project, web app only (no server or API change). Status: approved by the human on 2026-12-23.

Points marked **(call)** were proposed by the builder and approved with this document.

## Why

The human: "the board is confusing, showing all the tickets together, without a division between projects.
I'd like a board divided by project, where the active and closed sessions are by project too. Keep the view of
all active sessions as well." And: "the interface always seems designed mobile first. I use it on the desktop most
of the time. Mobile must still work well."

Home today splits by status first and by project second: one project's name appears under Todo, In Progress, In
Review and Backlog, and again in the Sessions list and in the ended sessions. On a wide screen it is still a
phone's stack: sessions, project line and tickets one under the other. On the Mac on this date: 7 mapped
projects, 2 live sessions, 97 ended ones (34 Factorybook, 10 with no project).

## Goals

- Everything about a project is in one place: its tickets, its active sessions, its ended ones, its actions.
- Every active session, across projects and machines, is always in view on the desktop.
- The desktop layout is designed for the desktop. The phone has everything too, in one column.

## Non-goals

- The ticket, filter, launch and creation sheets, the terminal page, the other pages, the server.
- New colours, typefaces or animation: `DESIGN.md` holds (neutral greys, lime for the human's action, 12/14/16px).

## Anti-goals

- Blocks, rows or cards that move because a session changed state.
- A fold or a cap that hides a filter's match, or a session that needs the human.
- Actions that appear only on hover.

## Approaches

- **A. Every project, one under the other, with all active sessions in a fixed left column. Picked by the
  human.** Projects are compared by scrolling. Cost: a longer page than B.
- **B. One project at a time**, chosen from a list in the left column. More room, but the other projects'
  tickets are only a count. A gives this too: a project's name shows it alone.
- **C. Keep the status columns and mark the projects more strongly.** Not offered: a project would still be
  spread over four places, which is the complaint.

## Design

### Desktop, from 1024px

```
Mojito   Home  Services  Schedules  Settings                       [New ticket] [New session]
──────────────────┬──────────────────────────────────────────────────────────────────────────
Active sessions 2 │ Projects                                   favourites  [Search] [Filter]
                  │ All projects  Factorybook 13  Weflo 12  5 with nothing open
Factorybook       │
 ● Landing page   │ ⌄ Factorybook 13                          + Session Git Pull Clean 3 …
   Which one do   │ Sessions 1       Todo 10        In Progress 1    In Review 2
   you want?      │ ● Landing page   [RIC-627]      [RIC-640]        [RIC-618]
   09:16          │ › 34 ended       [RIC-631]                       [RIC-622]
                  │                  Show 5 more
Mojito            │ › 40 in the backlog
 ● Home redesign  │ ──────────────────────────────────────────────────────────────────────
                  │ ⌄ Mojito    › 21 ended   › 6 in the backlog     + Session Git Pull …
                  │ ● Home redesign
                  │ ──────────────────────────────────────────────────────────────────────
                  │ StudioM     › 13 ended                          + Session Git Pull …
                  │ ──────────────────────────────────────────────────────────────────────
                  │ ⌄ Weflo 12                                + Session Git Pull Clean …
```

(The numbers in the sketch are illustrative.)

**Left column: Active sessions.**
- 18rem, on the left edge under the top bar, scrolling on its own: the same place and width as the terminal
  page's sidebar, so opening a session leaves the list where it was. **(call)**
- Every live session (`liveEverywhere`), by project then machine, newest first, as in the sidebar. A row adds
  what the sidebar does not say: the end of claude's last message, or the question it is blocked on, and since
  when. A row that needs the human has the amber ring.
- No filter, search or project pick ever touches it. It cannot be hidden on Home, and with nothing running it
  keeps its place and says "No sessions running.", so the page never shifts.
- Offline machines are named at its foot. A failure to load the sessions shows here, with Retry.

**Project blocks.** One per mapped project, in name order. A project known only from a session (a
peer's, or one no longer mapped) takes its alphabetical place too, with its sessions and no project actions. General is last: sessions only, with New session as its one action, and only if it has any.

A block has:
- **A heading that stays under the top bar while its block scrolls**, so one always knows whose tickets these are.
  It has the fold, the name, the count of active tickets, and today's actions (`ProjectActions`). The name shows that
  project alone; again, all of them. The heading keeps the actions then too: they leave the project line. **(call)**
- **Sessions**, the first column: each active session of the project on one compact line (dot, name, the state's
  word when the dot does not say it, the machine when there are peers), a link to its terminal. Ticket sessions
  are included, though their card shows the state too. **(call)**
- **"N ended"** under them, closed: rows with the time, Resume and Remove (3 s Undo), newest first, five then
  "Show N more", and "Remove all", which now acts on this project only. With peers they are under their
  machine's name, five for each, as today, and "Remove all" covers every machine's: its second tap says how many and
  on how many machines. There is no button that removes every project's any more. **(call)** As today, an ended session whose ticket has a card is not
  listed here: its Resume is in the ticket's sheet.
- **Todo, In Progress, In Review**, with their counts, and today's cards, order and Done. The columns have equal
  widths and line up from one project to the next; an empty one keeps its heading and place. "Other" is added only in a
  block whose project has a custom status, whose columns then do not line up with the others'.
- **The backlog**, closed, across the block's foot.
- A cap of five cards for Todo and In Review with "Show N more", as today. With one project shown alone there is no cap.
  **(call)**

A project with no active ticket has no status columns: it is **one line**, its heading, with "N ended" and "N in the
backlog" on it, opening below. An active session adds its own compact line under the heading and nothing
else, so one that starts or ends moves the page by a line, and a change of state never does. Shown alone,
such a project also says "No active tickets in <project>." **(call)**

**Folding.** Only the human folds a block. The choice is kept in this browser, per project. A folded
heading still shows the ticket count and the number of active sessions, and an amber dot if one needs the human. A
search, a status, label, priority or Active filter, or showing the project alone, opens the block without
changing the kept choice; folding it meanwhile lasts until the filters change. A project that is one line
with no active session has nothing to fold, so no fold control.

**Filters** stay in the url with today's meaning. They narrow the tickets and drop the blocks with no match; a
block that stays keeps its sessions. General and the blocks with only sessions are dropped by any filter that is not
a pick of their own project.

**Loading and failures.** The left column and the blocks load apart. If the tickets fail, one error with Retry
stands over the blocks, which still show their sessions, ended ones and actions; with no tickets to tell which ended
sessions have a card, all of them are listed. If the projects fail, the error takes the blocks' place.

**Width of the block**, by container query, both layouts rendered and CSS choosing, as today:

| Block width | Layout |
|---|---|
| from 60rem (a 1440px window) | Sessions, then the status columns |
| 48 to 60rem (a 1280px window) | Sessions on top, the status columns under them |
| under 48rem | One list, as on the phone |

### Phone and narrow windows, under 1024px

```
Mojito                      [Menu]
Active sessions 2
 ● Landing page              09:16
   Which one do you want?
 ● Home redesign
Projects          [Search] [Filter]
All projects  Factorybook 13  Weflo…
⌄ Factorybook 13                 …
  ● Landing page
  In Review 2     cards
  In Progress 1   cards
  Todo 10         cards, Show 5 more
  › 40 in the backlog
  › 34 ended
[  New ticket  ] [  New session  ]
```

- The active sessions come first, as rows, as today. Then the same blocks, with the same headings (sticky too), folds,
  actions (in the "…" menu) and lists: nothing is left out.
- Statuses are one under the other, In Review first. Touch targets are 40px and safe areas are paid, as
  everywhere. The bottom bar with the two New actions stays.

### What stays as it is

The created-tickets strip (above the project line), favourites, search, the project line's names and its
menu, the banners, the ticket inspector, the palette, Remove's and Done's Undo. `j`/`k` go through the left
column, then the cards; the sessions inside the blocks are left out, being the same ones again. **(call)**

## Earlier decisions this reverses

- Status columns across projects (2026-12-02), and the 2026-12-15 order of sessions over tickets at full width: under 1024px it stays.
- The sidebar's place only on the terminal page: Home now has a column there too.
- All the ended sessions in one list under "N ended sessions", with one Remove all.
- `CLAUDE.md`'s "phone-first" for redesigned features becomes "desktop first, phone complete".

## Constraints

- Pure logic in `src/lib`, tested in node; Home's eager chunk carries no zod.
- Order comes only from names, creation time and priority. The page is not measured in JavaScript.
- Every session address keeps its host: `mj-<slug>-git` exists on every machine.
- Ended sessions wait for the tickets to answer (or to fail): before that every ticket session looks cardless.
- `CLAUDE.md` and `DESIGN.md` are updated with the code.

## Done when

- Unit tests cover the blocks (mapped, session-only, General, a quiet project, filters, one alone, tickets failed), the folds
  (kept choice, a filter opening one, unreadable storage) and the caps. `pnpm test && pnpm typecheck` pass.
- Seen in a browser at 1920, 1440, 1280, 1024 and 375px, in both themes: no sessions, many, one that needs the
  human in a folded block, an offline peer, 34 ended sessions, long project names, one project alone, a search.
  Nothing overlaps, and no name is cut where it could wrap.

## Left to the builder

Component names and file split, how the left column shares code with `SessionSidebar`, how modals centre beside
it, what happens over 120rem, the storage key, the order of the steps. Each step leaves Home usable.
