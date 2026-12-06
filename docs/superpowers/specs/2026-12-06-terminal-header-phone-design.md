# Terminal header on the phone (RIC-642)

## Why

On a phone the session page's header ran past the right edge: on a peer's session (Sidebar, Back,
identity, "on macbook-pro-di-riccardo-2", Running, Notes, Git, Docs, + menu) it needed ~500 pt of a
414 pt screen. The identity shrank to nothing and the + menu — New ticket and New session, which the
ticket asked for — was off screen, so it looked missing.

## Goals / non-goals

- Every action reachable at 375 pt, a peer's needs-input session included; the ticket id still shown.
- New ticket and New session reachable on the phone.
- Non-goal: changing anything from `sm` up beyond where the host name sits.
- Anti-goal: shortening or abbreviating the peer's name (every client calls a machine the same).

## Approaches

1. **One ⋮ menu below `sm`, host under the title** (picked): New ticket, New session, Git graph,
   Docs in one menu; Notes stays a button (it carries the count); the host is a second muted line of
   the identity block, at every width.
2. Shorten the host name / drop it on the phone: breaks the naming rule, and hides whose session it is.
3. Horizontally scrollable header: actions still hidden, nothing says there are more.

## Design

- Below `sm`: Sidebar, Back, identity, alert, state, Notes, ⋮. The ⋮ (`EllipsisVertical`, as the
  board's toolbar) holds New ticket, New session, then — with a project — a separator, Git graph and
  Docs (links carrying `host` and `ticket` as the buttons do).
- From `sm`: unchanged — Git, Docs, + ticket, session as separate buttons.
- Identity: a column; line 1 as today (ticket id/status/title, or name · project), line 2 only for a
  peer: `on <peer>` plus ` · offline`, `text-xs text-muted-foreground`, truncating. The cold-load
  peer heading (url id only) gets the same second line.
