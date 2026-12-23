# Warn before launching a blocked ticket (RIC-666)

Date: 2026-12-23.

## Why

A ticket can be blocked by another in Linear, and Mojito never reads that: Launch starts an agent on work whose
prerequisite is not there yet. The human must be told before it starts.

## Approaches

1. Read the blockers with the 45 s ticket poll: there as soon as the sheet opens, but up to 45 s old, and the poll's
   query would go over Linear's complexity cap (10,000) unless its labels were limited.
2. **Read them live when the ticket sheet opens** (picked by the human): always current; Launch waits for the answer,
   and a read that fails needs its own words.
3. Check on the server at launch: covers API launches too, but one finds out only after tapping Launch.

## Design

- **Blocked** = the target of a Linear `blocks` relation whose source is still open, in any project. Closed is the
  state type `completed`, `canceled` or `duplicate`. In Review still blocks: that work may not be merged.
- Server: `LinearClient.issueBlockers(identifier)` reads the issue's `inverseRelations`; `GET
  /api/tickets/:id/blockers` → `{blockers: TicketBlocker[]}` (`identifier`, `title`, `url`, `statusName`; open ones
  only), 400 an invalid id, 404 an issue Linear lacks, 502 Linear failing: `/description`'s twin.
- Web, the ticket sheet's launch form, in the guard the offline-peer warning already uses (a notice, an outline
  "Launch anyway", two taps through `confirmTap`):
  - blocked: "RIC-666 is blocked by:" and one line per blocker, id (a link to Linear), status, title;
  - reading: Launch is disabled and says "Checking blockers…", 5 s at most;
  - unreadable (an error, or 5 s without an answer): "Could not check whether RIC-666 is blocked", with Retry, and the
    same two taps. Linear being down never prevents a launch, nor hides that nothing was checked;
  - both warnings at once: two notices, one guard.
- Read each time the form opens and on each return to the page; a re-read that fails keeps what was read.
- It warns, it never refuses: `POST /api/sessions` is unchanged, for API calls and peers' forwards too. The read goes to
  this instance (the board is local), whichever host is picked in "Run on".

## Left out

- Resume: that work has already started.
- A "blocked" mark on Home's cards: the ticket asks for the launch only.
