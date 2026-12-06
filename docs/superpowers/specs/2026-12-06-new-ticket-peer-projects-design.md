# New ticket: other nodes' projects too (RIC-643)

## Intent

The New ticket sheet's Project list showed only this instance's projects. A Linear ticket
belongs to no machine, so from any device the human should be able to file a ticket for any of
their projects, including one only the Mac (another node) maps.

## Approaches

- **A. Create it here, with the peer's team key (chosen).** This instance's create-ticket task
  runs as today; for a project only a peer maps, the server takes the team key from that peer's
  `/api/projects` (which the peer link already reads). The task card, its progress and Retry stay
  on this board. Assumes every node files into the same Linear workspace (they do: one human).
- **B. Relay `POST /api/tasks` to the peer.** The peer's own Linear key and team key, but the
  task card, a failure and Retry would live on the peer's board: here only a toast, a failure
  unseen. Rejected for that.

## Design

- **Peer link** keeps each project's team key beside its name (`PeerLink.teamKey(project)`,
  cleared with the snapshot on close). The snapshot sent to clients is unchanged: names only.
- **`PeerRegistry.teamKey(project)`**: the first online peer, in configuration order, that maps
  the project.
- **`POST /api/tasks`**: a project mapped here works as before. Otherwise the server looks the
  project up on the online peers (never a team key from the client); found, the task's input
  stores that `teamKey` (`TaskRecord.input.teamKey`, optional); not found, 400 `unknown project`.
- **Runner**: this instance's mapping first, else the stored `teamKey`, else
  `unknown project`. Stored at creation, so a Retry works with the peer offline.
- **Sheet**: the Project list is `freeLaunchProjects` (this instance's and every online peer's,
  once each, display order), as in New session. No "Run on": the ticket is created here. The
  preselected project (a peer session's included) is kept when it is in that list.
- The ticket is not on this board when its project is not mapped here: the Created row links to
  Linear, as for any ticket off the board. The peer shows it after its next poll.

## Non-goals

No per-node Linear workspaces; no relay of tasks to peers.
