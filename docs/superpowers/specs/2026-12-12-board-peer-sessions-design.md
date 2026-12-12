# Peers' sessions on the board — design

## Why

Factorybook is mapped on the Mac and on ai-tonic. ai-tonic's board showed one free session in it,
its own; the Mac's ran unseen. Ticket cards already show a peer's session (RIC-617), but the loose
rows — free sessions, commands, the git session, ticket sessions whose ticket left the board — came
from this instance only. The board should show every node's sessions.

## Goals / non-goals

- Goal: a peer's live loose sessions appear on this board, beside this instance's, on the phone list
  and on the desk.
- Non-goal: a peer-only project's tickets (Linear is polled for this instance's projects only).
- Non-goal: a peer's ended sessions — its snapshot carries live ones only; Resume and Remove stay
  this instance's.
- Anti-goal: rows grouped or reordered by host. The board, the cards and the sidebar never group by
  host inside a project.

## Approaches

- **One list, host on the badge (chosen).** Peer sessions join `groupBoard`'s sessions; each row's
  state pill names its host as the cards do. Same order as everything else.
- A separate "On <peer>" group per project: a second order to learn, and a project would read in
  two halves. Dropped.

## Design

- `groupBoard` takes the online peers' live sessions too. A peer ticket session whose ticket has a
  card here stays on the card (as today); every other one is a loose row.
- A peer row lands under its project when this instance maps it, else in General with its project
  named in the row (as a local session of an unmapped project).
- Newest first across hosts.
- With peers every loose row's pill names its host, `· mac` or `· here` (`HERE`); without peers,
  nothing. A peer row opens `/session/<id>?host=<peer>` (`sessionHref`) in this client.
- A peer row is never ended, so it offers no Resume or Remove.
- Filters as for local loose rows: `q` and `live=1` include them; a status, priority or label
  filter hides them.
- Desk: the strip over the columns follows (it reads the sections), and the rail's waiting dot
  counts peers' sessions (my call, as the waiting pill does).
- CLAUDE.md: "the board stays local" becomes "the ticket list stays local".

## Left to the builder

The shape that carries a row's host through `BoardSection.loose` (e.g. `{session, host}`), keys
that tell two hosts' equal ids apart, and the tests.
