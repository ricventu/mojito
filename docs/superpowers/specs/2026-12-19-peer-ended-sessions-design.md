# Ended sessions of every node

Approved 2026-12-19. Small change on top of `2026-12-15-sessions-first-home-design.md` and
`2026-11-02-peer-sessions-in-place-design.md`.

## Why

Home lists every node's live sessions but only this node's ended ones, so a past session can be found
and resumed only from the client of the node it ran on. Any client should find it, and resume or
remove it.

## What one sees

```
› 57 ended sessions
  Mojito
    ai-tonic
      RIC-640            Yesterday 21:32    Resume  Remove
    mac
      fix touch keys     Wed 10:05          Resume  Remove
```

- By project, in it by machine (this one first), newest first; a machine is named only with peers.
  Each machine's group shows the latest `TODO_CAP`, then "Show N more".
- A peer's row opens its "Session ended" page in this client (`?host=`), a cold load included, with
  Resume and Remove there too.
- Resume and Remove act on the node that holds the session. Remove keeps its 3 s Undo.
- "Remove all" covers every session listed, on every node, those behind "Show N more" too. Its second
  tap says so: "Remove 57 on 2 machines?" (the machines only when there is more than one).
- This node's ended ticket sessions stay out of the list when the ticket has a card here (Resume is in
  its sheet). A peer's are always listed: the sheet cannot resume those.
- An offline peer's ended sessions go with its live ones, and the offline line already says so.

## How

- The peer link already reads every session of a peer and drops the ended ones. It keeps them apart, in
  `PeerSnapshot.ended` (optional), so `sessions` still means live and no reader of it changes.
- `GET /api/peers` always carries `ended`; `peers.updated` carries it only when it changed (absent =
  unchanged): a working peer emits often, and 45 rows on each event would be a waste on a phone.
- The relay table gains `POST sessions/:id/resume` (the existing route) and `POST sessions/:id/remove`
  (new, the same as the DELETE: an ended row only, 409 for a live one). The relay still has no DELETE.
- An older peer already sends its ended rows and resumes; its remove is the catch-all 404, shown as
  "runs an older Mojito".
- Pending removals are keyed by host and id: ids are unique per node only.

## Approaches

- **In the peer snapshot (picked):** live, exact, emptied with the peer.
- The browser reading each peer's list through the relay: stale when something is removed elsewhere.
- Copying the rows into this node's database: duplicates to keep in sync.

## Not in scope

A peer's ended session in the ticket sheet or on a card; any Kill.
